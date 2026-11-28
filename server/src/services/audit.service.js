import { createHash, randomUUID } from 'node:crypto';

function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}

const digest = value => createHash('sha256').update(canonical(value)).digest('hex');
const genesis = '0'.repeat(64);

export function audit(state, event, actorId, workflow, details = {}) {
  const entry = {
    id: randomUUID(),
    sequence: state.auditLogs.length + 1,
    previousHash: state.auditLogs.at(-1)?.hash ?? genesis,
    timestamp: new Date().toISOString(), event, actorId,
    workflowId: workflow.id, repository: workflow.repository, details,
  };
  const persisted = JSON.parse(JSON.stringify(entry));
  state.auditLogs.push({ ...persisted, hash: digest(persisted) });
}

export function verifyAudit(entries) {
  let previous = genesis;
  for (const [index, { hash, ...entry }] of entries.entries()) {
    if (entry.previousHash !== previous || entry.sequence !== index + 1 || hash !== digest(entry)) {
      return { valid: false, checked: index, failedAt: entry.sequence };
    }
    previous = hash;
  }
  return { valid: true, checked: entries.length, head: previous };
}
