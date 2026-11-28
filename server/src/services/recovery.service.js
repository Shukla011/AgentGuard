import { decision, recordAction, transition } from './execution.service.js';
import { IssueError, marker } from '../integrations/github.service.js';
import { canAccess, canReview } from '../engine/policy.engine.js';

export function createRecovery(store, github) {
  async function rollback(id, actor, reconcile = false) {
    const claim = await store.change(state => {
      const current = state.workflows.find(item => item.id === id);
      if (reconcile ? current.status !== 'ROLLING_BACK' || current.leaseUntil > Date.now() : current.status !== 'EXECUTED') {
        return { workflow: current };
      }
      const currentActor = state.users.find(user => user.id === actor.id);
      const repo = state.repositories.find(item => item.name === current.repository);
      if (!currentActor || !canAccess(currentActor, repo) || !canReview(currentActor)) return { workflow: current };
      for (const earlier of state.actions.filter(item => item.workflowId === id && item.status === 'PENDING')) {
        earlier.status = 'INTERRUPTED';
        earlier.result = { uncertain: true, message: 'The earlier attempt ended before verification was recorded.' };
      }
      const attempt = state.actions.filter(item => item.workflowId === id && item.type === 'CLOSE_ISSUE').length + 1;
      const action = recordAction(state, current, 'rollback-' + id + '-' + attempt, 'CLOSE_ISSUE');
      current.leaseUntil = Date.now() + 60000;
      current.activeAttemptId = action.id;
      return { action, workflow: transition(state, current, 'ROLLING_BACK', actor.id, 'Verifying the issue before compensation.') };
    });
    if (!claim.action) return claim.workflow;
    const { workflow, action } = claim;
    let issue;
    let failure;
    let write = false;
    let accepted = false;
    try {
      issue = await github.get(workflow.repository, workflow.issue.number);
      const original = workflow.issueSnapshot;
      const owned = issue.body.includes(marker('create-' + id));
      const sameContent = owned && issue.title === original.title && issue.body === original.body
        && issue.comments === original.comments && JSON.stringify(issue.labels) === JSON.stringify(original.labels);
      if (!(reconcile && sameContent && issue.state === 'closed')) {
        if (!sameContent || issue.state !== 'open' || issue.updatedAt !== original.updatedAt) {
          throw new IssueError('The issue changed after execution. Compensation requires manual review.');
        }
        if (reconcile) throw new IssueError('The earlier close is still unconfirmed. Check again before making any changes.', true);
        write = true;
        await github.close(workflow.repository, issue.number);
        accepted = true;
        issue = await github.get(workflow.repository, issue.number);
        if (issue.state !== 'closed' || !issue.body.includes(marker('create-' + id))) throw new IssueError('Issue closure could not be verified.', true);
      }
    } catch (error) {
      failure = { message: error instanceof IssueError ? error.message : 'Rollback verification failed.', uncertain: reconcile || accepted || Boolean(error.uncertain) || (write && !(error instanceof IssueError)) };
    }
    return store.change(state => {
      const current = state.workflows.find(item => item.id === id);
      if (current.activeAttemptId !== action.id) return current;
      current.activeAttemptId = null;
      const record = state.actions.find(item => item.id === action.id);
      current.leaseUntil = null;
      record.status = failure ? 'FAILED' : 'VERIFIED';
      record.result = failure ?? { number: issue.number, state: 'closed' };
      decision(state, current, 'VERIFICATION', 'COMPENSATING_READBACK', current.issue.number, record.result, [], failure ? 'FAILED' : 'VALIDATED');
      if (failure) return transition(state, current, failure.uncertain ? 'ROLLING_BACK' : 'EXECUTED', actor.id, failure.message);
      current.issue.state = 'closed';
      return transition(state, current, 'ROLLED_BACK', actor.id, 'Issue closed. Its history remains available.', record.result);
    });
  }
  return { rollback };
}
