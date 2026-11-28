import React, { useEffect, useState } from 'react';
import { ArrowLeft, Braces, ChevronDown, ExternalLink, GitBranch, History, RotateCcw, ShieldCheck, Waypoints } from 'lucide-react';
import { api } from '../services/api.js';
import { CardTitle, Empty, Heading, Status, date, pct, shortId, workflowTitle } from '../components/ui.jsx';

const typeNames = {
  EXTRACTION: 'Report extraction', CLASSIFICATION: 'Issue classification', SCORING: 'Priority scoring',
  SIMILARITY: 'Duplicate detection', AUTHORIZATION: 'Permission check', ROUTING: 'Policy routing', VERIFICATION: 'Execution verification',
};
const signalNames = { model: 'Model estimate', completeness: 'Field completeness', schema: 'Schema validation', evidence: 'Evidence consistency', context: 'Repository context' };

export default function WorkflowDetails({ id, user, refresh }) {
  const [workflow, setWorkflow] = useState(null);
  const [decisions, setDecisions] = useState([]);
  const [actions, setActions] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const reviewer = ['REVIEWER', 'ADMIN'].includes(user.role);

  async function load() {
    const [item, steps, attempts] = await Promise.all([api('/workflows/' + id), api('/workflows/' + id + '/decisions'), api('/workflows/' + id + '/actions')]);
    setWorkflow(item);
    setDecisions(steps);
    setActions(attempts);
  }
  useEffect(() => { load().catch(failure => setError(failure.message)); }, [id]);
  useEffect(() => {
    if (!['ANALYZING', 'EXECUTING', 'ROLLING_BACK'].includes(workflow?.status) || workflow.recoveryAvailable) return;
    const timer = setTimeout(() => load().catch(failure => setError(failure.message)), 4000);
    return () => clearTimeout(timer);
  }, [workflow]);

  async function act(action) {
    setBusy(true);
    setError('');
    try {
      await api('/workflows/' + id + '/' + action, { method: 'POST' });
      setConfirm(false);
      await load();
      refresh();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  if (!workflow) return <p className={error ? 'error' : 'notice'} role={error ? 'alert' : 'status'}>{error || 'Loading workflow…'}</p>;

  const retry = user.role !== 'VIEWER' && (workflow.actorId === user.id || reviewer)
    && ['FAILED', 'READY', 'EXECUTING', 'ANALYZING', 'ROLLING_BACK'].includes(workflow.status)
    && (workflow.status !== 'ROLLING_BACK' || reviewer) && workflow.recoveryAvailable;
  return <>
    <a className="back" href="#/workflows"><ArrowLeft size={15} /> Workflows</a>
    <Heading title={workflowTitle(workflow)} action={<Status value={workflow.status} />}>
      <span className="mono">{shortId(id)}</span> <span className="gap-dot">·</span> {workflow.repository}
    </Heading>
    <div className="split">
      <div className="stack">
        <section className="panel">
          <CardTitle icon={Waypoints} title="Decision explorer">Follow the checks from report extraction to issue verification.</CardTitle>
          {decisions.length === 0 ? <Empty>Decisions appear as the workflow finishes analysis.</Empty> : <div className="timeline">
            {decisions.map((step, index) => <details key={step.id} className="timeline-step" open={step.type === 'ROUTING' ? true : undefined}>
              <summary><span className="step-index">{String(index + 1).padStart(2, '0')}</span><span><strong>{typeNames[step.type]}</strong><small className="mono">{step.method.replaceAll('_', ' ')}</small></span><span className={['FAILED', 'DENIED'].includes(step.status) ? 'step-status red-text' : 'step-status'}>{step.status.toLowerCase()}</span><ChevronDown size={16} /></summary>
              <div className="step-body">
                <span className="muted">{date(step.timestamp)}{step.confidence !== null && ' · score ' + pct(step.confidence)}</span>
                {step.evidence.length > 0 && <ul className="evidence">{step.evidence.map((quote, index) => <li key={index}>{quote}</li>)}</ul>}
                <h3>Input</h3><pre>{JSON.stringify(step.input, null, 2)}</pre>
                <h3>Output</h3><pre>{JSON.stringify(step.output, null, 2)}</pre>
              </div>
            </details>)}
          </div>}
        </section>
        <section className="panel"><CardTitle icon={Braces} title="Original report" /><p className="report">{workflow.input}</p></section>
      </div>
      <aside className="stack">
        <section className="panel">
          <CardTitle icon={ShieldCheck} title="Gateway result" />
          <div className="body-pad summary">
            <Status value={workflow.status} />
            <p>{workflow.reason}</p>
            <dl><div><dt>Category</dt><dd>{workflow.category ?? '—'}</dd></div><div><dt>Priority</dt><dd>{workflow.priority ?? '—'}</dd></div>
              <div><dt>Issue</dt><dd>{workflow.issue ? workflow.issue.url ? <a className="inline-action" href={workflow.issue.url} target="_blank" rel="noreferrer">#{workflow.issue.number} <ExternalLink size={13} /></a> : '#' + workflow.issue.number + ' · sandbox' : '—'}</dd></div>
              {workflow.duplicate?.issue && <div><dt>Matches</dt><dd>{workflow.duplicate.issue.url ? <a className="inline-action" href={workflow.duplicate.issue.url} target="_blank" rel="noreferrer">{workflow.duplicate.issue.title} <ExternalLink size={13} /></a> : workflow.duplicate.issue.title}</dd></div>}
            </dl>
            {workflow.status === 'PENDING_REVIEW' && <a className="button" href={'#/approvals/' + id}>Open approval</a>}
          </div>
        </section>
        {workflow.confidence && <section className="panel">
          <CardTitle icon={GitBranch} title="Confidence" action={<span className="confidence-total mono">{pct(workflow.confidence.score)}</span>}>Weighted routing heuristic</CardTitle>
          <div className="body-pad bars">{Object.entries(workflow.confidence.signals).map(([key, value]) => <div key={key}>
            <span>{signalNames[key]}</span><span className="mono">{pct(value)}</span><progress max="1" value={value} aria-label={signalNames[key]} />
          </div>)}</div>
        </section>}
        <section className="panel">
          <CardTitle icon={History} title="Recovery" />
          <div className="body-pad stack compact">
            {actions.length ? actions.map(action => <div className="attempt" key={action.id}><strong>{action.type.replaceAll('_', ' ')}</strong><span>{action.status}</span></div>) : <p className="muted">No provider actions recorded.</p>}
            {retry && <button className="button" onClick={() => act('retry')} disabled={busy}><RotateCcw size={15} />{busy ? 'Checking…' : workflow.uncertain || ['EXECUTING', 'ROLLING_BACK'].includes(workflow.status) ? 'Reconcile original action' : 'Retry workflow'}</button>}
            {reviewer && workflow.status === 'EXECUTED' && (confirm ? <div className="stack compact"><p className="notice">Close the issue after checking for changes?</p><button className="button danger" disabled={busy} onClick={() => act('rollback')}>Confirm issue closure</button><button className="button quiet" onClick={() => setConfirm(false)} disabled={busy}>Cancel</button></div> : <button className="button" onClick={() => setConfirm(true)}><RotateCcw size={15} /> Roll back issue</button>)}
            {error && <p className="error" role="alert">{error}</p>}
          </div>
        </section>
      </aside>
    </div>
  </>;
}
