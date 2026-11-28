import { randomUUID } from 'node:crypto';
import { redact, reportSchema } from '../schemas/report.js';
import { canAccess, route, unsupportedInstruction } from './policy.engine.js';
import { scorePriority } from './priority.engine.js';
import { detectDuplicate } from './duplicate.engine.js';
import { assessConfidence } from './confidence.engine.js';
import { decision, transition } from '../services/execution.service.js';

export const issueLabels = (category, priority) => [{
  BUG: 'bug', FEATURE: 'enhancement', DOCUMENTATION: 'documentation', QUESTION: 'question',
}[category], 'priority:' + priority.toLowerCase()];

export function createOrchestrator({ store, github, interpreter, executor }) {
  async function submit(actor, { report, repository, idempotencyKey, scenario }) {
    const input = redact(report);
    const claim = await store.change(state => {
      const existing = state.workflows.find(item => item.actorId === actor.id && item.idempotencyKey === idempotencyKey);
      if (existing) return { workflow: existing, created: false, conflict: existing.input !== input || existing.repository !== repository || existing.scenario !== scenario };
      const timestamp = new Date().toISOString();
      const workflow = {
        id: randomUUID(), actorId: actor.id, repository, input, idempotencyKey,
        scenario, createdAt: timestamp, updatedAt: timestamp,
        confidence: null, proposal: null, category: null, priority: null, duplicate: null, issue: null,
      };
      const repo = state.repositories.find(item => item.name === repository);
      const authorized = canAccess(actor, repo);
      workflow.outsideScope = !authorized;
      state.workflows.push(workflow);
      workflow.leaseUntil = Date.now() + 60000;
      transition(state, workflow, 'ANALYZING', actor.id, 'Report received.');
      return { workflow, repo, created: true, authorized };
    });
    if (!claim.created) return claim;
    return { created: true, workflow: await analyze(claim.workflow, claim.repo, actor, claim.authorized) };
  }

  async function analyze(workflow, repo, actor, authorized) {
    const input = workflow.input;
    const unsupported = unsupportedInstruction(input);
    let parsed;
    let analysisError;
    let duplicate;
    if (authorized && !unsupported) {
      try {
        const result = await interpreter.interpret(input);
        const redacted = result && typeof result === 'object'
          ? JSON.parse(JSON.stringify(result, (_, value) => typeof value === 'string' ? redact(value) : value))
          : result;
        parsed = reportSchema.safeParse(redacted);
        if (parsed.success) duplicate = detectDuplicate(parsed.data, (await github.list(workflow.repository)).filter(issue => issue.state === 'open'));
      } catch {
        analysisError = 'A provider was unavailable during analysis. Retry to re-run the checks.';
      }
    }

    const finished = await store.change(state => {
      const current = state.workflows.find(item => item.id === workflow.id);
      const valid = Boolean(parsed?.success);
      const report = parsed?.data;
      const priority = valid ? scorePriority(input, report.category) : null;
      const confidence = valid ? assessConfidence(report, input, repo.topics) : null;
      const evidence = report?.evidence.filter(quote => input.includes(quote)) ?? [];
      const evidenceStatus = valid && confidence.signals.evidence < 1 ? 'UNVERIFIED' : 'VALIDATED';
      const skipped = !authorized || unsupported || (!parsed && analysisError);
      const invalidFields = parsed?.error?.issues.map(issue => issue.path.join('.') || '(result)') ?? [];
      decision(state, current, 'EXTRACTION', interpreter.method, input, report ?? { invalidFields },
        evidence, skipped ? 'SKIPPED' : valid ? evidenceStatus : 'FAILED', report?.confidence ?? null);
      decision(state, current, 'CLASSIFICATION', interpreter.method, input,
        valid ? { category: report.category, component: report.component } : null, evidence, valid ? evidenceStatus : 'SKIPPED', report?.confidence ?? null);
      decision(state, current, 'SCORING', 'SEVERITY_RULES', valid ? { category: report.category, impact: report.impact } : null,
        priority, priority ? [priority.rule] : [], valid ? 'VALIDATED' : 'SKIPPED');
      decision(state, current, 'SIMILARITY', 'TITLE_JACCARD', report?.title ?? null, duplicate ?? null,
        duplicate?.matched ? [duplicate.issue.title] : [], duplicate ? 'VALIDATED' : 'SKIPPED', duplicate?.score ?? null);
      decision(state, current, 'AUTHORIZATION', 'RBAC_ALLOWLIST', { role: actor.role, repository: current.repository },
        { authorized, action: 'CREATE_ISSUE', unsupported }, [], authorized && !unsupported ? 'VALIDATED' : 'DENIED');
      const outcome = analysisError ? { status: 'FAILED', reason: analysisError } : route({
        authorized, valid, unsupported, duplicate: duplicate?.matched, score: confidence?.score, evidence: confidence?.signals.evidence,
        highRisk: priority?.priority === 'CRITICAL',
      });
      current.analysisError = Boolean(analysisError);
      current.leaseUntil = null;
      current.confidence = confidence;
      current.duplicate = duplicate?.matched ? duplicate : null;
      if (valid) {
        current.title = report.title;
        current.category = report.category;
        current.priority = priority.priority;
        current.proposal = { title: report.title, body: report.summary, labels: issueLabels(report.category, priority.priority) };
      }
      decision(state, current, 'ROUTING', 'ACCOUNTABILITY_POLICY', { signals: confidence?.signals ?? null, highRisk: current.priority === 'CRITICAL' },
        outcome, [outcome.reason], 'VALIDATED', confidence?.score ?? null);
      if (outcome.status !== 'READY') {
        decision(state, current, 'VERIFICATION', 'POLICY_CHECK', outcome.status, { externalWrite: false }, [], 'SKIPPED');
      }
      current.processingMs = Date.now() - Date.parse(current.createdAt);
      return transition(state, current, outcome.status, actor.id, outcome.reason);
    });
    return finished.status === 'READY' ? executor.run(finished.id, actor, ['READY']) : finished;
  }

  async function retryAnalysis(id, actor) {
    const claim = await store.change(state => {
      const workflow = state.workflows.find(item => item.id === id);
      const repository = state.repositories.find(item => item.name === workflow.repository);
      const authorized = canAccess(actor, repository);
      const eligible = (workflow.status === 'FAILED' && workflow.analysisError)
        || (workflow.status === 'ANALYZING' && workflow.leaseUntil <= Date.now());
      if (!eligible || !authorized) return { workflow };
      workflow.leaseUntil = Date.now() + 60000;
      transition(state, workflow, 'ANALYZING', actor.id, 'Re-running report validation.');
      return { workflow, repository, authorized };
    });
    return claim.authorized ? analyze(claim.workflow, claim.repository, actor, true) : claim.workflow;
  }

  return { submit, retryAnalysis };
}
