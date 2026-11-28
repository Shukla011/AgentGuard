import React, { useState } from 'react';
import { ArrowRight, ClipboardCheck, FileText } from 'lucide-react';
import { api } from '../services/api.js';
import { CardTitle, Empty, Heading, Status, shortId, workflowTitle } from '../components/ui.jsx';

const categories = ['BUG', 'FEATURE', 'DOCUMENTATION', 'QUESTION'];
const priorities = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

function Review({ workflow, user, refresh }) {
  const [draft, setDraft] = useState({ title: workflow.proposal.title, body: workflow.proposal.body, category: workflow.category, priority: workflow.priority });
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const allowed = ['REVIEWER', 'ADMIN'].includes(user.role) && workflow.actorId !== user.id;
  const update = event => setDraft({ ...draft, [event.target.name]: event.target.value });

  async function act(action) {
    setError('');
    setBusy(true);
    try {
      await api('/workflows/' + workflow.id + '/' + action, { method: 'POST', body: action === 'approve' ? draft : { reason } });
      refresh();
      location.hash = '#/workflows/' + workflow.id;
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel">
    <CardTitle icon={FileText} title="Review proposal" action={<Status value={workflow.status} />}>{workflow.reason}</CardTitle>
    <p className="report review-report">{workflow.input}</p>
    <a href={'#/workflows/' + workflow.id} className="inline-action decision-link">Inspect decisions <ArrowRight size={15} /></a>
    <form className="form" onSubmit={event => { event.preventDefault(); act('approve'); }}>
      <fieldset disabled={!allowed || busy}>
        <label>Issue title<input required name="title" maxLength={120} value={draft.title} onChange={update} /></label>
        <label>Issue description<textarea required name="body" rows={5} maxLength={3000} value={draft.body} onChange={update} /></label>
        <div className="two-fields">
          <label>Category<select name="category" value={draft.category} onChange={update}>{categories.map(value => <option key={value}>{value}</option>)}</select></label>
          <label>Priority<select name="priority" value={draft.priority} onChange={update}>{priorities.map(value => <option key={value}>{value}</option>)}</select></label>
        </div>
        <button className="button primary" type="submit">{busy ? 'Saving…' : 'Approve and execute'}</button>
      </fieldset>
    </form>
    {allowed ? <div className="form reject-form"><label>Rejection reason<input value={reason} maxLength={500} onChange={event => setReason(event.target.value)} /></label>
      <button className="button danger" disabled={busy || !reason.trim()} onClick={() => act('reject')}>Reject proposal</button>
    </div> : <p className="notice body-pad">An independent reviewer must decide on this proposal.</p>}
    {error && <p className="error body-pad" role="alert">{error}</p>}
  </section>;
}

export default function ApprovalQueue({ workflows, id, user, refresh }) {
  const pending = workflows.filter(item => item.status === 'PENDING_REVIEW');
  const selected = pending.find(item => item.id === id) ?? pending[0];
  return <>
    <Heading title="Approvals">Review the original report and edit the proposed issue before execution.</Heading>
    <div className="split queue">
      <section className="panel"><CardTitle icon={ClipboardCheck} title="Review queue" action={<span className="status amber">{pending.length} pending</span>} />
        {pending.length ? <div className="decision-list">{pending.map(item => <a className={selected.id === item.id ? 'selected' : ''} key={item.id} href={'#/approvals/' + item.id}>
          <span><strong>{workflowTitle(item)}</strong><small className="mono secondary">{shortId(item.id)}</small></span><ArrowRight size={15} />
        </a>)}</div> : <Empty>No proposals are awaiting review.</Empty>}
      </section>
      {selected && <Review key={selected.id} workflow={selected} user={user} refresh={refresh} />}
    </div>
  </>;
}
