import { randomUUID } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

afterEach(() => vi.unstubAllGlobals());

it.skipIf(!process.env.QA_MONGO_URI)('persists concurrent live-mode workflows in MongoDB through the OpenAI and Octokit adapters', async () => {
  const uri = new URL(process.env.QA_MONGO_URI);
  uri.pathname = '/agentguard_qa_' + randomUUID().replaceAll('-', '');
  const repository = 'example/agentguard-test';
  const email = 'admin@example.test';
  const password = 'local-test-password';
  const config = {
    demo: false, mongoUri: uri.href, jwtSecret: 'unit-only-secret-and-test-key-123456',
    adminEmail: email, adminPassword: password, repository, openaiKey: 'test-model-key',
    openaiModel: 'test-structured-model', githubToken: 'test-github-token',
  };

  const records = [];
  const created = [];
  const mockProvider = vi.fn(async (value, options) => {
    const url = new URL(value);
    const method = options.method;
    const body = options.body ? JSON.parse(options.body) : null;
    records.push({ host: url.host, method, path: url.pathname, body });
    if (url.host === 'api.openai.com') {
      const { report } = JSON.parse(body.messages[1].content);
      return Response.json({ choices: [{ message: { content: JSON.stringify({
        title: report.split('.')[0], summary: report, observed: report, expected: '',
        component: 'dashboard', impact: 'every time', category: 'BUG',
        evidence: ['dashboard crashes', 'every time'], confidence: .96,
      }) } }] });
    }
    if (url.host !== 'api.github.com') throw new Error('Unexpected provider request.');
    const prefix = '/repos/' + repository;
    if (url.pathname === prefix + '/labels') return Response.json([{ name: 'bug' }, { name: 'priority:high' }]);
    if (url.pathname === prefix + '/issues' && method === 'GET') return Response.json(created);
    if (url.pathname === prefix + '/issues' && method === 'POST') {
      const issue = {
        ...body, state: 'open', number: 1, comments: 0, html_url: 'https://github.com/' + repository + '/issues/1',
        created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      };
      created.push(issue);
      return Response.json(issue, { status: 201 });
    }
    if (url.pathname === prefix + '/issues/1' && method === 'GET') return Response.json(created[0]);
    if (url.pathname === prefix + '/issues/1' && method === 'PATCH') {
      created[0].state = body.state;
      return Response.json(created[0]);
    }
    return Response.json({ message: 'Unexpected test route.' }, { status: 404 });
  });
  vi.stubGlobal('fetch', mockProvider);

  let service = await createApp(config);
  let second;
  try {
    const { body: auth } = await request(service.app).post('/api/auth/login').send({ email, password }).expect(200);
    const headers = { Authorization: 'Bearer ' + auth.token };
    const { body: applicant } = await request(service.app).post('/api/auth/register')
      .send({ email: 'developer@example.test', password: 'other-test-password' }).expect(201);
    await request(service.app).get('/api/repositories').set('Authorization', 'Bearer ' + applicant.token).expect(200, []);
    await request(service.app).patch('/api/users/' + applicant.user.id).set(headers)
      .send({ role: 'DEVELOPER', repositoryAccess: true }).expect(200);

    const payload = {
      report: 'The dashboard crashes during a nightly report export. It happens every time after changing the timezone.',
      repository, idempotencyKey: randomUUID(),
    };
    second = await createApp(config);
    const responses = await Promise.all([service, second].map(instance => request(instance.app).post('/api/workflows')
      .set('Authorization', 'Bearer ' + applicant.token).send(payload)));
    expect(responses.map(response => response.status).sort()).toEqual([200, 201]);
    expect(responses[0].body.id).toBe(responses[1].body.id);
    expect(created).toHaveLength(1);
    expect(records.filter(event => event.host === 'api.openai.com')).toHaveLength(1);
    expect(records.find(event => event.host === 'api.openai.com').body.response_format.json_schema.strict).toBe(true);
    expect(records.filter(event => event.host === 'api.github.com' && event.method === 'POST')).toHaveLength(1);

    await service.store.close();
    service = await createApp(config);
    const id = responses[0].body.id;
    const { body: saved } = await request(service.app).get('/api/workflows/' + id).set(headers).expect(200);
    expect(saved).toMatchObject({ status: 'EXECUTED', issue: { number: 1 } });
    const { body: steps } = await request(service.app).get('/api/workflows/' + id + '/decisions').set(headers).expect(200);
    expect(steps).toHaveLength(7);
    const { body: integrity } = await request(service.app).get('/api/audit/verify').set(headers).expect(200);
    expect(integrity).toMatchObject({ valid: true, checked: 4 });
    const { body: rollback } = await request(service.app).post('/api/workflows/' + id + '/rollback').set(headers).expect(200);
    expect(rollback.status).toBe('ROLLED_BACK');
    expect(created[0].state).toBe('closed');
  } finally {
    await Promise.allSettled([service.store.close(), second?.store.close()]);
  }
});
