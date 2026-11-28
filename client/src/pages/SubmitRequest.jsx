import React, { useRef, useState } from 'react';
import { ArrowRight, Ban, CircleAlert, FileText, GitBranch, GitPullRequest, ShieldCheck, Timer } from 'lucide-react';
import { api } from '../services/api.js';
import { CardTitle, Heading } from '../components/ui.jsx';

const examples = [
  { title: 'Valid bug', icon: CircleAlert, text: 'The dashboard crashes when exporting a large CSV file. It happens every time and affects all users.' },
  { title: 'Needs review', icon: GitPullRequest, text: 'Could the workspace maybe remember the last tab?' },
  { title: 'Unauthorized', icon: Ban, repository: 'external/private-repo', text: 'The settings page freezes when applying a language change. It happens every time after pressing Save.' },
  { title: 'Provider timeout', icon: Timer, scenario: 'timeout', text: 'The reports editor loses the selected timezone after I reopen a saved weekly report. The preview switches to UTC.' },
];

export default function SubmitRequest({ repositories, mode, user, refresh }) {
  const [repository, setRepository] = useState(repositories[0]?.name ?? '');
  const [report, setReport] = useState('');
  const [example, setExample] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submission = useRef(null);
  const scenario = example?.scenario;

  function select(item) {
    setExample(item);
    setReport(item.text);
    setRepository(item.repository ?? repositories[0]?.name ?? '');
    setError('');
  }

  async function submit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    const payload = { repository, report, scenario };
    const snapshot = JSON.stringify(payload);
    if (submission.current?.snapshot !== snapshot) submission.current = { snapshot, key: crypto.randomUUID() };
    try {
      const result = await api('/workflows', { method: 'POST', body: { ...payload, idempotencyKey: submission.current.key } });
      refresh();
      location.hash = '#/workflows/' + result.id;
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <Heading title="New request">Turn an unstructured report into a proposal for the accountability gateway.</Heading>
    <div className="split">
      <section className="panel">
        <CardTitle icon={FileText} title="Issue intake">Describe what happened in your own words.</CardTitle>
        <form className="form" onSubmit={submit}>
          <label>Target repository<select value={repository} onChange={event => setRepository(event.target.value)} required disabled={busy}>
            {!repositories.length && <option value="">No authorized repositories</option>}
            {repositories.map(item => <option key={item.name}>{item.name}</option>)}
            {example?.repository && <option>{example.repository}</option>}
          </select></label>
          <label>Report<textarea value={report} onChange={event => setReport(event.target.value)} minLength={3} maxLength={6000} rows={9}
            disabled={busy} placeholder="What happened? Include the affected area, steps to reproduce, expected behavior, and impact." required /></label>
          <div className="form-footer"><span className="mono muted">{report.length.toLocaleString()} / 6,000</span><button className="button primary" disabled={busy || user.role === 'VIEWER' || !repository || report.trim().length < 3}>
            {busy ? 'Running checks…' : 'Run workflow'} <ArrowRight size={16} />
          </button></div>
          {user.role === 'VIEWER' && <p className="notice">Your role has read-only access.</p>}
          {error && <p className="error" role="alert">{error}</p>}
        </form>
      </section>
      <aside className="stack">
        {mode === 'sandbox' && <section className="panel"><CardTitle icon={GitBranch} title="Try a scenario">Load a sample report or write a fresh one.</CardTitle>
          <div className="scenarios">{examples.map(({ icon: Icon, ...item }) => <button className={example?.title === item.title ? 'selected' : ''} key={item.title} disabled={busy} onClick={() => select(item)}>
            <Icon size={16} />{item.title}<ArrowRight size={15} />
          </button>)}</div>
        </section>}
        <section className="panel note"><ShieldCheck size={21} /><h2>Accountability gateway</h2>
          <p>Repository scope, structured output, evidence, risk, and duplicate checks determine whether a proposal can execute.</p>
          {mode === 'sandbox' && <p>Sandbox runs use local issues and rule-based extraction.</p>}
        </section>
      </aside>
    </div>
  </>;
}
