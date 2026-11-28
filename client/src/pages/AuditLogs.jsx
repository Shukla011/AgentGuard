import React, { useState } from 'react';
import { ChevronDown, History, ShieldCheck } from 'lucide-react';
import { api } from '../services/api.js';
import { CardTitle, Empty, Heading, date, shortId } from '../components/ui.jsx';

export default function AuditLogs({ entries, workflows }) {
  const [check, setCheck] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [scope, setScope] = useState('');
  const visible = entries.filter(item => !scope || scope === item.workflowId);

  async function verify() {
    setBusy(true);
    setError('');
    try { setCheck(await api('/audit/verify')); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <>
    <Heading title="Audit logs" action={<button className="button primary" onClick={verify} disabled={busy}><ShieldCheck size={17} />{busy ? 'Verifying…' : 'Verify integrity'}</button>}>
      Inspect state changes, execution attempts, and compensating actions.
    </Heading>
    {check && <p role="status" className={check.valid ? 'success' : 'error'}>{check.valid ? 'Audit chain verified · ' + check.checked + ' events checked.' : 'Audit chain integrity failed' + (check.failedAt ? ' at event ' + check.failedAt : '') + '.'}</p>}
    {error && <p className="error" role="alert">{error}</p>}
    <section className="panel">
      <CardTitle icon={History} title="Event history" action={<select aria-label="Filter by workflow" value={scope} onChange={event => setScope(event.target.value)}><option value="">All workflows</option>{workflows.map(item => <option key={item.id} value={item.id}>{shortId(item.id)}</option>)}</select>}>{visible.length} recorded events</CardTitle>
      {visible.length ? <div className="audit-list">{visible.map(entry => <details key={entry.id}>
        <summary><span className="mono muted">#{entry.sequence}</span><strong>{entry.event.replaceAll('_', ' ')}</strong><span className="mono">{shortId(entry.workflowId)}</span><span className="muted">{date(entry.timestamp)}</span><ChevronDown size={16} /></summary>
        <div className="step-body"><a className="inline-action" href={'#/workflows/' + entry.workflowId}>Open workflow</a><pre>{JSON.stringify({ actor: entry.actorId, details: entry.details, previousHash: entry.previousHash, hash: entry.hash }, null, 2)}</pre></div>
      </details>)}</div> : <Empty>No audit events are visible.</Empty>}
    </section>
  </>;
}
