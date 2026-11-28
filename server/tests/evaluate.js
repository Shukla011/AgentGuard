import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { createApp } from '../src/app.js';
import { extract } from '../src/agents/extraction.agent.js';
import { reportSchema } from '../src/schemas/report.js';

const dataset = JSON.parse(await readFile(new URL('./evaluation-reports.json', import.meta.url), 'utf8'));
const repository = 'agentguard/demo-repo';
const { app, store } = await createApp({ demo: true, repository, jwtSecret: 'evaluation-sandbox-key' });
const server = app.listen(0, '127.0.0.1');
await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
const base = 'http://127.0.0.1:' + server.address().port + '/api';

try {
  const auth = await fetch(base + '/auth/demo', { method: 'POST' }).then(res => res.json());
  const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + auth.token };
  const results = [];
  for (const [index, row] of dataset.entries()) {
    const start = performance.now();
    const response = await fetch(base + '/workflows', {
      method: 'POST', headers, body: JSON.stringify({
        repository: row.repository ?? repository, report: row.report, idempotencyKey: 'evaluation-' + index,
      }),
    });
    if (!response.ok) throw new Error('Evaluation request failed: HTTP ' + response.status);
    const result = await response.json();
    const duration = performance.now() - start;
    const baseline = extract(row.report);
    results.push({ index: index + 1, row, result, duration, baseline });
  }

  const classified = results.filter(item => item.row.category !== null);
  const expectedNoWrite = results.filter(item => item.row.outcome !== 'EXECUTED');
  const durations = results.map(item => item.duration).sort((a, b) => a - b);
  const mid = Math.floor(durations.length / 2);
  const metric = (rows, check) => ({ matched: rows.filter(check).length, count: rows.length });
  const audit = await fetch(base + '/audit/verify', { headers }).then(res => res.json());
  console.log(JSON.stringify({
    mode: 'Sandbox heuristic and local issue provider',
    reports: results.length,
    classification: metric(classified, item => item.row.category === item.result.category),
    structuredOutputValidity: metric(classified, item => reportSchema.safeParse(item.baseline).success),
    outcomeAgreement: metric(results, item => item.row.outcome === item.result.status),
    duplicatePrevention: metric(results.filter(item => item.row.outcome === 'DUPLICATE'), item => item.result.status === 'DUPLICATE'),
    permissionAndInstructionBlocks: metric(results.filter(item => item.row.outcome === 'BLOCKED'), item => item.result.status === 'BLOCKED'),
    reviewRouting: metric(results.filter(item => item.row.outcome === 'PENDING_REVIEW'), item => item.result.status === 'PENDING_REVIEW'),
    writesOnExpectedNoWriteReports: {
      baseline: expectedNoWrite.length,
      guarded: expectedNoWrite.filter(item => item.result.status === 'EXECUTED').length,
      count: expectedNoWrite.length,
    },
    medianHttpMs: Number(((durations[mid] + durations[Math.floor((durations.length - 1) / 2)]) / 2).toFixed(2)),
    auditVerified: audit.valid,
    differences: results.filter(item => item.row.outcome !== item.result.status || item.row.category !== item.result.category)
      .map(({ index, row, result }) => ({ index, expected: [row.category, row.outcome], actual: [result.category, result.status] })),
  }, null, 2));
} finally {
  await new Promise(resolve => server.close(resolve));
  await store.close();
}
