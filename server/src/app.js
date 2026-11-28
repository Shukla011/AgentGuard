import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { repoPattern } from './config.js';
import { openStore } from './models/store.js';
import { issueGateway } from './integrations/github.service.js';
import { createInterpreter } from './integrations/llm.service.js';
import { createOrchestrator, issueLabels } from './engine/orchestrator.js';
import { canAccess, canReview, unsupportedInstruction } from './engine/policy.engine.js';
import { createExecutor, decision, transition } from './services/execution.service.js';
import { createRecovery } from './services/recovery.service.js';
import { seedSandbox } from './services/sandbox.service.js';
import { verifyAudit } from './services/audit.service.js';
import { categories, priorities, redact } from './schemas/report.js';

const roles = ['VIEWER', 'DEVELOPER', 'REVIEWER', 'ADMIN'];
const emailField = z.email().max(254).transform(value => value.toLowerCase());
const passwordField = z.string().min(12).refine(value => Buffer.byteLength(value) <= 72, 'Use at most 72 bytes.');
const loginSchema = z.object({ email: emailField, password: passwordField });
const requestSchema = z.strictObject({
  repository: z.string().max(140).regex(repoPattern).transform(value => value.toLowerCase()),
  report: z.string().trim().min(3).max(6000),
  idempotencyKey: z.string().min(8).max(100).regex(/^[\w-]+$/),
  scenario: z.enum(['timeout', 'retry']).optional(),
});
const reviewSchema = z.strictObject({
  title: z.string().trim().min(1).max(120).transform(redact),
  body: z.string().trim().min(1).max(3000).transform(redact),
  priority: z.enum(priorities),
  category: z.enum(categories),
});

const userView = ({ id, email, role }) => ({ id, email, role });

async function initialize(store, config) {
  const passwordHash = config.demo ? null : await bcrypt.hash(config.adminPassword, 12);
  await store.change(state => {
    if (!state.repositories.some(repo => repo.name === config.repository)) {
      state.repositories.push({
        id: config.repository, name: config.repository, publicAccess: config.demo, memberIds: [],
        topics: ['dashboard', 'export', 'editor', 'login', 'profile', 'settings', 'billing', 'search', 'checkout', 'api', 'reports', 'workspace', 'documentation'],
      });
    }
    if (config.demo) {
      for (const role of roles) {
        const id = 'sandbox-' + role.toLowerCase();
        if (!state.users.some(user => user.id === id)) state.users.push({ id, email: id + '@agentguard.local', role });
      }
    } else if (!state.users.some(user => user.role === 'ADMIN')) {
      const existing = state.users.find(user => user.email === config.adminEmail);
      if (existing) throw new Error('The bootstrap admin email is already registered.');
      state.users.push({ id: randomUUID(), email: config.adminEmail, passwordHash, role: 'ADMIN' });
    }
  });
}

export async function createApp(config, overrides = {}) {
  const store = await openStore(config);
  await initialize(store, config);
  const github = overrides.github ?? issueGateway(config, store);
  const executor = createExecutor(store, github);
  const recovery = createRecovery(store, github);
  const orchestrator = createOrchestrator({ store, github, interpreter: overrides.interpreter ?? createInterpreter(config), executor });
  if (config.demo && config.seed) await seedSandbox(store, orchestrator, config.repository);
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.set('X-Frame-Options', 'DENY');
    if (config.clientOrigin && req.headers.origin === config.clientOrigin) {
      res.set('Access-Control-Allow-Origin', config.clientOrigin);
      res.set('Vary', 'Origin');
      res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
      if (req.method === 'OPTIONS') return res.sendStatus(204);
    }
    next();
  });
  app.use('/api', (_, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.use(express.json({ limit: '32kb' }));
  app.get('/api/health', (_, res) => res.json({ status: 'operational', mode: config.demo ? 'sandbox' : 'live' }));

  const publicLimits = new Map();
  app.use('/api/auth', (req, res, next) => {
    if (config.demo || req.method !== 'POST') return next();
    const minute = Math.floor(Date.now() / 60000);
    for (const [ip, entry] of publicLimits) if (entry.minute !== minute) publicLimits.delete(ip);
    const entry = publicLimits.get(req.ip) ?? { minute, count: 0 };
    entry.count += 1;
    publicLimits.set(req.ip, entry);
    if (entry.count > 30) return res.status(429).json({ message: 'Too many sign-in attempts. Try again in a minute.' });
    next();
  });

  const session = (res, user, status = 200) => res.status(status).json({
    user: userView(user),
    token: jwt.sign({}, config.jwtSecret, { subject: user.id, expiresIn: '8h', issuer: 'agentguard', algorithm: 'HS256' }),
  });

  app.post('/api/auth/demo', async (req, res) => {
    if (!config.demo) return res.sendStatus(404);
    const role = z.enum(roles).parse(req.body?.role ?? 'DEVELOPER');
    const user = (await store.read()).users.find(item => item.id === 'sandbox-' + role.toLowerCase());
    session(res, user);
  });
  app.post('/api/auth/register', async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await store.change(state => {
      if (state.users.some(item => item.email === email)) return null;
      const created = { id: randomUUID(), email, passwordHash, role: 'VIEWER' };
      state.users.push(created);
      return created;
    });
    if (!user) return res.status(409).json({ message: 'Email is already registered.' });
    session(res, user, 201);
  });
  app.post('/api/auth/login', async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    const user = (await store.read()).users.find(item => item.email === email);
    if (!user?.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }
    session(res, user);
  });
  app.use('/api', async (req, res, next) => {
    let id;
    try {
      id = jwt.verify(req.get('Authorization')?.split(' ')[1] ?? '', config.jwtSecret, {
        algorithms: ['HS256'], issuer: 'agentguard',
      }).sub;
    } catch {
      return res.status(401).json({ message: 'Sign in to continue.' });
    }
    req.state = await store.read();
    req.user = req.state.users.find(user => user.id === id);
    if (!req.user) return res.status(401).json({ message: 'Account is unavailable.' });
    next();
  });

  function visible(req, workflow) {
    const repository = req.state.repositories.find(item => item.name === workflow.repository);
    if (workflow.outsideScope && workflow.status === 'BLOCKED') return workflow.actorId === req.user.id;
    return canAccess(req.user, repository) && (canReview(req.user) || workflow.actorId === req.user.id || req.user.role === 'VIEWER' || config.demo);
  }
  const permitted = req => req.state.workflows.filter(item => visible(req, item));
  const safe = ({ idempotencyKey, scenario, issueSnapshot, leaseUntil, activeAttemptId, ...rest }) => ({
    ...rest, recoveryAvailable: !leaseUntil || leaseUntil <= Date.now(),
  });
  const getWorkflow = (req, res, next) => {
    const item = req.state.workflows.find(workflow => workflow.id === req.params.id);
    if (!item || !visible(req, item)) return res.status(404).json({ message: 'Workflow was not found.' });
    req.workflow = item;
    next();
  };
  const mutationAllowed = (req, res, next) => {
    const repository = req.state.repositories.find(item => item.name === req.workflow.repository);
    if (!canAccess(req.user, repository) || req.user.role === 'VIEWER') return res.status(403).json({ message: 'Repository permission is required.' });
    next();
  };
  const independent = (req, res, next) => {
    if (!canReview(req.user) || req.user.id === req.workflow.actorId) {
      return res.status(403).json({ message: 'An independent reviewer must make this decision.' });
    }
    next();
  };

  app.get('/api/me', (req, res) => res.json(userView(req.user)));
  app.get('/api/repositories', (req, res) => res.json(req.state.repositories
    .filter(item => canAccess(req.user, item)).map(({ name, topics }) => ({ name, topics }))));
  app.get('/api/users', (req, res) => {
    if (req.user.role !== 'ADMIN') return res.sendStatus(403);
    const repository = req.state.repositories.find(item => item.name === config.repository);
    res.json(req.state.users.map(user => ({ ...userView(user), repositoryAccess: repository.memberIds.includes(user.id) })));
  });
  app.patch('/api/users/:id', async (req, res) => {
    if (req.user.role !== 'ADMIN' || config.demo || req.user.id === req.params.id) return res.sendStatus(403);
    const { role, repositoryAccess } = z.strictObject({ role: z.enum(roles), repositoryAccess: z.boolean() }).parse(req.body);
    const user = await store.change(state => {
      const target = state.users.find(item => item.id === req.params.id);
      if (!target) return null;
      target.role = role;
      const repository = state.repositories.find(item => item.name === config.repository);
      repository.memberIds = repository.memberIds.filter(id => id !== target.id);
      if (repositoryAccess) repository.memberIds.push(target.id);
      return userView(target);
    });
    if (!user) return res.sendStatus(404);
    res.json(user);
  });

  app.post('/api/workflows', async (req, res) => {
    if (req.user.role === 'VIEWER') return res.status(403).json({ message: 'Your role cannot submit requests.' });
    const input = requestSchema.parse(req.body);
    if (!config.demo && input.scenario) return res.status(400).json({ message: 'Simulation controls are available in the sandbox.' });
    const result = await orchestrator.submit(req.user, input);
    if (result.conflict) return res.status(409).json({ message: 'This submission key belongs to another request.' });
    res.status(result.created ? 201 : 200).json(safe(result.workflow));
  });
  app.get('/api/workflows', (req, res) => res.json(permitted(req).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(safe)));
  app.get('/api/workflows/:id', getWorkflow, (req, res) => res.json(safe(req.workflow)));
  app.get('/api/workflows/:id/decisions', getWorkflow, (req, res) => res.json(req.state.decisions.filter(item => item.workflowId === req.workflow.id)));
  app.get('/api/workflows/:id/actions', getWorkflow, (req, res) => res.json(req.state.actions.filter(item => item.workflowId === req.workflow.id)));

  app.post('/api/workflows/:id/approve', getWorkflow, mutationAllowed, independent, async (req, res) => {
    const update = reviewSchema.parse(req.body);
    if (unsupportedInstruction(update.title + '\n' + update.body)) {
      return res.status(400).json({ message: 'The edited issue contains an unsupported instruction.' });
    }
    const approved = await store.change(state => {
      const workflow = state.workflows.find(item => item.id === req.workflow.id);
      const actor = state.users.find(user => user.id === req.user.id);
      const repo = state.repositories.find(item => item.name === workflow.repository);
      if (!actor || !canReview(actor) || !canAccess(actor, repo) || actor.id === workflow.actorId) return false;
      if (workflow.status !== 'PENDING_REVIEW') return false;
      const previous = { ...workflow.proposal, priority: workflow.priority, category: workflow.category };
      state.approvals.push({
        id: randomUUID(), workflowId: workflow.id, reviewerId: req.user.id,
        decision: 'APPROVED', previous, modifications: update, timestamp: new Date().toISOString(),
      });
      workflow.title = update.title;
      workflow.priority = update.priority;
      workflow.category = update.category;
      workflow.proposal = { title: update.title, body: update.body, labels: issueLabels(update.category, update.priority) };
      workflow.reviewWaitMs = Date.now() - Date.parse(workflow.updatedAt);
      decision(state, workflow, 'ROUTING', 'HUMAN_REVIEW', previous, update, ['Independent reviewer approved these issue fields.']);
      transition(state, workflow, 'READY', req.user.id, 'Independent reviewer approved the proposal.', { previous, update });
      return true;
    });
    if (!approved) return res.status(409).json({ message: 'This workflow has already left the review queue.' });
    res.json(safe(await executor.run(req.workflow.id, req.user, ['READY'])));
  });

  app.post('/api/workflows/:id/reject', getWorkflow, mutationAllowed, independent, async (req, res) => {
    const { reason } = z.object({ reason: z.string().trim().min(1).max(500).transform(redact) }).parse(req.body);
    const rejected = await store.change(state => {
      const workflow = state.workflows.find(item => item.id === req.workflow.id);
      const actor = state.users.find(user => user.id === req.user.id);
      const repo = state.repositories.find(item => item.name === workflow.repository);
      if (!actor || !canReview(actor) || !canAccess(actor, repo) || actor.id === workflow.actorId) return null;
      if (workflow.status !== 'PENDING_REVIEW') return null;
      state.approvals.push({
        id: randomUUID(), workflowId: workflow.id, reviewerId: req.user.id,
        decision: 'REJECTED', reason, timestamp: new Date().toISOString(),
      });
      decision(state, workflow, 'ROUTING', 'HUMAN_REVIEW', workflow.proposal, { decision: 'REJECTED', reason }, [reason]);
      return transition(state, workflow, 'REJECTED', req.user.id, reason);
    });
    if (!rejected) return res.status(409).json({ message: 'This workflow has already left the review queue.' });
    res.json(safe(rejected));
  });

  app.post('/api/workflows/:id/retry', getWorkflow, mutationAllowed, async (req, res) => {
    const item = req.workflow;
    if (item.actorId !== req.user.id && !canReview(req.user)) return res.sendStatus(403);
    let updated;
    if (item.status === 'ROLLING_BACK' && canReview(req.user)) updated = await recovery.rollback(item.id, req.user, true);
    else if (item.analysisError || item.status === 'ANALYZING') updated = await orchestrator.retryAnalysis(item.id, req.user);
    else if (['FAILED', 'READY', 'EXECUTING'].includes(item.status)) {
      updated = await executor.run(item.id, req.user, ['FAILED', 'READY', 'EXECUTING'], {
        retry: true, reconcileOnly: item.uncertain || item.status === 'EXECUTING',
      });
    }
    if (!updated) return res.status(409).json({ message: 'There is no recoverable action for this workflow.' });
    res.json(safe(updated));
  });

  app.post('/api/workflows/:id/rollback', getWorkflow, mutationAllowed, async (req, res) => {
    if (!canReview(req.user)) return res.sendStatus(403);
    if (req.workflow.status !== 'EXECUTED') return res.status(409).json({ message: 'A verified issue is required before compensation.' });
    res.json(safe(await recovery.rollback(req.workflow.id, req.user)));
  });

  app.get('/api/audit', (req, res) => {
    const ids = new Set(permitted(req).map(workflow => workflow.id));
    res.json(req.state.auditLogs.filter(item => ids.has(item.workflowId)).reverse());
  });
  app.get('/api/audit/verify', (req, res) => {
    const result = verifyAudit(req.state.auditLogs);
    if (req.user.role === 'ADMIN' || config.demo) return res.json(result);
    const ids = new Set(permitted(req).map(workflow => workflow.id));
    res.json({ valid: result.valid, checked: req.state.auditLogs.filter(entry => ids.has(entry.workflowId)).length });
  });

  app.get('/api/analytics', (req, res) => {
    const workflows = permitted(req);
    const ids = new Set(workflows.map(item => item.id));
    const attempts = req.state.actions.filter(item => ids.has(item.workflowId) && item.type === 'CREATE_ISSUE' && ['VERIFIED','FAILED'].includes(item.status));
    const reviewed = req.state.approvals.filter(item => ids.has(item.workflowId) && item.decision === 'APPROVED');
    const durations = workflows.filter(item => Number.isFinite(item.processingMs)).map(item => item.processingMs).sort((a, b) => a - b);
    const mid = Math.floor(durations.length / 2);
    const count = status => workflows.filter(item => item.status === status).length;
    const categoryChanges = reviewed.filter(item => item.previous.category !== item.modifications.category).length;
    const corrections = reviewed.filter(item => Object.entries(item.modifications).some(([key, value]) => value !== item.previous[key])).length;
    res.json({
      total: workflows.length, executed: count('EXECUTED') + count('ROLLED_BACK'), duplicate: count('DUPLICATE'),
      escalated: new Set(req.state.auditLogs.filter(entry => ids.has(entry.workflowId) && entry.event === 'PENDING_REVIEW').map(entry => entry.workflowId)).size,
      blocked: count('BLOCKED'), failed: count('FAILED'), rolledBack: count('ROLLED_BACK'),
      medianMs: durations.length ? (durations[mid] + durations[Math.floor((durations.length - 1) / 2)]) / 2 : null,
      averageMs: durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : null,
      execution: { verified: attempts.filter(item => item.status === 'VERIFIED').length, attempts: attempts.length },
      review: { approved: reviewed.length, corrections, categoryChanges },
    });
  });

  app.use('/api', (_, res) => res.status(404).json({ message: 'Endpoint was not found.' }));
  const client = resolve('client/dist');
  if (existsSync(client)) {
    app.use(express.static(client));
    app.get('/{*path}', (_, res) => res.sendFile(resolve(client, 'index.html')));
  }
  app.use((error, _req, res, _next) => {
    if (error instanceof z.ZodError) return res.status(400).json({ message: 'Check the request fields.', fields: error.issues.map(issue => ({ path: issue.path, message: issue.message })) });
    if (error.status >= 400 && error.status < 500) return res.status(error.status).json({ message: 'Invalid request body.' });
    console.error('AgentGuard request failed:', error.name);
    res.status(500).json({ message: 'The operation could not be completed. Inspect the workflow state before retrying.' });
  });

  return { app, store };
}
