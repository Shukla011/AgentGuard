import { randomUUID } from 'node:crypto';
import { audit } from './audit.service.js';
import { marker, IssueError } from '../integrations/github.service.js';
import { canAccess } from '../engine/policy.engine.js';
import { detectDuplicate } from '../engine/duplicate.engine.js';

export function decision(state, workflow, type, method, input, output, evidence = [], status = 'VALIDATED', confidence = null) {
  const row = {
    id: randomUUID(), workflowId: workflow.id, type, method, input, output, evidence, status, confidence,
    position: state.decisions.filter(item => item.workflowId === workflow.id).length + 1,
    timestamp: new Date().toISOString(),
  };
  state.decisions.push(row);
}

export function transition(state, workflow, status, actorId, reason, details = {}) {
  workflow.status = status;
  workflow.reason = reason;
  workflow.updatedAt = new Date().toISOString();
  audit(state, status, actorId, workflow, { reason, ...details });
  return workflow;
}

export function recordAction(state, workflow, key, type) {
  const action = {
    id: randomUUID(), workflowId: workflow.id, idempotencyKey: key, type,
    status: 'PENDING', timestamp: new Date().toISOString(), result: null,
  };
  state.actions.push(action);
  return action;
}

function confirms(issue, proposal, key) {
  return issue.state === 'open'
    && issue.title === proposal.title
    && issue.body.trimEnd() === (proposal.body + '\n\n' + marker(key)).trimEnd()
    && proposal.labels.every(label => issue.labels.includes(label));
}

export function createExecutor(store, github) {
  async function run(id, actor, allowedStates, { retry = false, reconcileOnly = false } = {}) {
    const claim = await store.change(state => {
      const workflow = state.workflows.find(item => item.id === id);
      const repository = state.repositories.find(item => item.name === workflow.repository);
      if (!allowedStates.includes(workflow.status) || (workflow.status === 'EXECUTING' && workflow.leaseUntil > Date.now())) return { workflow };
      const currentActor = state.users.find(user => user.id === actor.id);
      if (!currentActor || !canAccess(currentActor, repository) || currentActor.role === 'VIEWER') return {
        workflow: transition(state, workflow, 'BLOCKED', actor.id, 'Repository permission was unavailable at the execution gate.'),
      };
      if (workflow.analysisError) return { workflow };
      const conflicting = state.workflows.filter(item => item.id !== id && item.repository === workflow.repository
        && (['EXECUTING', 'EXECUTED', 'ROLLING_BACK'].includes(item.status) || item.uncertain))
        .map(item => ({ title: item.proposal.title, number: item.issue?.number ?? null, url: item.issue?.url ?? null }));
      const duplicate = detectDuplicate(workflow.proposal, conflicting);
      if (!reconcileOnly && !workflow.uncertain && duplicate.matched) {
        workflow.duplicate = duplicate;
        decision(state, workflow, 'VERIFICATION', 'EXECUTION_LOCK', workflow.proposal.title, duplicate, [], 'SKIPPED');
        return { workflow: transition(state, workflow, 'DUPLICATE', actor.id, 'A matching workflow has reserved or created this issue.') };
      }
      for (const earlier of state.actions.filter(item => item.workflowId === id && item.status === 'PENDING')) {
        earlier.status = 'INTERRUPTED';
        earlier.result = { uncertain: true, message: 'The earlier attempt ended before verification was recorded.' };
      }
      const key = 'create-' + id;
      const attempt = state.actions.filter(item => item.workflowId === id && item.type === 'CREATE_ISSUE').length + 1;
      const action = recordAction(state, workflow, key + '-' + attempt, 'CREATE_ISSUE');
      workflow.leaseUntil = Date.now() + 120000;
      workflow.activeAttemptId = action.id;
      transition(state, workflow, 'EXECUTING', actor.id, reconcileOnly ? 'Checking GitHub for the original write.' : 'Issue write reserved.', { attempt });
      return { workflow, action, key, reconcile: reconcileOnly || Boolean(workflow.uncertain) };
    });
    if (!claim.action) return claim.workflow;
    const { workflow, action, key } = claim;
    let issue = null;
    let failure = null;
    let writeStarted = false;
    let accepted = false;
    try {
      const candidates = await github.list(workflow.repository, claim.reconcile ? workflow.createdAt : undefined);
      const existing = candidates.find(item => item.body.trimEnd().endsWith(marker(key)));
      if (!existing && claim.reconcile) {
        throw new IssueError('Original write is still unconfirmed. Check again after GitHub has updated.', true);
      }
      if (!existing) {
        const duplicate = detectDuplicate(workflow.proposal, candidates.filter(item => item.state === 'open'));
        if (duplicate.matched) return store.change(state => {
          const current = state.workflows.find(item => item.id === id);
          if (current.activeAttemptId !== action.id) return current;
          current.activeAttemptId = null;
          current.leaseUntil = null;
          state.actions.find(item => item.id === action.id).status = 'SKIPPED';
          current.duplicate = duplicate;
          decision(state, current, 'VERIFICATION', 'DUPLICATE_RECHECK', current.proposal.title, duplicate, [], 'SKIPPED');
          return transition(state, current, 'DUPLICATE', actor.id, 'A matching open issue appeared before execution.');
        });
        writeStarted = true;
        const created = await github.create(workflow.repository, workflow.proposal, key, retry ? null : workflow.scenario);
        accepted = true;
        issue = await github.get(workflow.repository, created.number);
      } else {
        accepted = true;
        issue = await github.get(workflow.repository, existing.number);
      }
      if (!confirms(issue, workflow.proposal, key)) throw new IssueError('The issue exists but its fields or labels could not be verified.', true);
    } catch (error) {
      const uncertain = claim.reconcile || accepted || Boolean(issue) || error.uncertain || (writeStarted && !(error instanceof IssueError));
      failure = { message: error instanceof IssueError ? error.message : 'The issue response could not be verified.', uncertain };
    }
    return store.change(state => {
      const current = state.workflows.find(item => item.id === id);
      if (current.activeAttemptId !== action.id) return current;
      current.activeAttemptId = null;
      const record = state.actions.find(item => item.id === action.id);
      current.leaseUntil = null;
      current.uncertain = Boolean(failure?.uncertain);
      record.status = failure ? 'FAILED' : 'VERIFIED';
      record.result = failure ?? { number: issue.number, url: issue.url, reconciled: claim.reconcile };
      current.issue = issue ? { number: issue.number, url: issue.url, state: issue.state } : current.issue;
      const verification = failure ?? { number: issue.number, labels: issue.labels, reconciled: claim.reconcile };
      decision(state, current, 'VERIFICATION', 'PROVIDER_READBACK', { action: 'CREATE_ISSUE', attemptId: action.id }, verification,
        [], failure ? 'FAILED' : 'VALIDATED');
      if (failure) return transition(state, current, 'FAILED', actor.id, failure.message, { uncertain: failure.uncertain });
      current.issueSnapshot = issue;
      current.processingMs = Date.now() - Date.parse(current.createdAt) - (current.reviewWaitMs ?? 0);
      return transition(state, current, 'EXECUTED', actor.id, claim.reconcile ? 'Original issue found and verified. No second write was sent.' : 'Issue created and verified with a readback.', record.result);
    });
  }
  return { run };
}
