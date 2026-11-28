import React, { useEffect, useState } from 'react';
import { GitBranch, Shield, SlidersHorizontal, Users } from 'lucide-react';
import { confidenceScore, weights } from '../../../server/src/engine/confidence.engine.js';
import { route } from '../../../server/src/engine/policy.engine.js';
import { api } from '../services/api.js';
import { CardTitle, Empty, Heading, Status } from '../components/ui.jsx';

const signalLabels = { model: 'Model confidence', completeness: 'Field completeness', schema: 'Schema validation', evidence: 'Evidence consistency', context: 'Context match' };
const roles = ['VIEWER', 'DEVELOPER', 'REVIEWER', 'ADMIN'];

function Simulator() {
  const [signals, setSignals] = useState({ model: 0.92, completeness: 1, schema: 1, evidence: 0.9, context: 0.8 });
  const [authorized, setAuthorized] = useState(true);
  const [highRisk, setHighRisk] = useState(false);
  const score = confidenceScore(signals);
  const result = route({ authorized, valid: signals.schema === 1, highRisk, score, evidence: signals.evidence });
  return <section className="panel">
    <CardTitle icon={SlidersHorizontal} title="Confidence policy simulator">Adjust the signals to see how the gateway would route a report.</CardTitle>
    <div className="body-pad stack">
      {Object.entries(signals).map(([key, value]) => <label className="slider" key={key}>
        <span>{signalLabels[key]} <small className="muted">({weights[key] * 100}% weight)</small></span><span className="mono">{Math.round(value * 100)}%</span>
        <input type="range" min="0" max="100" value={Math.round(value * 100)} onChange={event => setSignals({ ...signals, [key]: Number(event.target.value) / 100 })} />
      </label>)}
      <label className="check"><input type="checkbox" checked={authorized} onChange={event => setAuthorized(event.target.checked)} /> Repository permission granted</label>
      <label className="check"><input type="checkbox" checked={highRisk} onChange={event => setHighRisk(event.target.checked)} /> High-risk action</label>
      <div className="sim-outcome"><strong>{(score * 100).toFixed(1)}%</strong><Status value={result.status} /></div><p className="muted">{result.reason}</p>
    </div>
  </section>;
}

function AccessRow({ member, current }) {
  const [role, setRole] = useState(member.role);
  const [access, setAccess] = useState(member.repositoryAccess);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  async function save(event) {
    event.preventDefault();
    setStatus('');
    setBusy(true);
    try {
      await api('/users/' + member.id, { method: 'PATCH', body: { role, repositoryAccess: access } });
      setStatus('Saved.');
    } catch (failure) {
      setStatus(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <form className="access-row" onSubmit={save}>
    <strong>{member.email}</strong>
    {current ? <span>{member.role} · signed in</span> : <>
      <label>Role<select value={role} onChange={event => setRole(event.target.value)}>{roles.map(item => <option key={item}>{item}</option>)}</select></label>
      <label className="check"><input type="checkbox" checked={access} onChange={event => setAccess(event.target.checked)} /> Repository access</label>
      <button className="button" disabled={busy}>Save access</button>{status && <span role="status">{status}</span>}
    </>}
  </form>;
}

export default function Settings({ repositories, mode, user }) {
  const [people, setPeople] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    if (mode === 'live' && user.role === 'ADMIN') api('/users').then(setPeople).catch(failure => setError(failure.message));
  }, [mode, user.role]);

  return <>
    <Heading title="Settings">Repository access, workspace mode, and policy simulation.</Heading>
    <div className="split">
      <Simulator />
      <aside className="stack">
        <section className="panel"><CardTitle icon={GitBranch} title="Authorized repositories" />
          {repositories.length ? <div className="body-pad stack">{repositories.map(item => <span className="mono" key={item.name}>{item.name}</span>)}</div> : <Empty>No repository access has been granted.</Empty>}
        </section>
        <section className="panel"><CardTitle icon={Shield} title="Workspace" />
          <div className="body-pad stack compact"><span>Mode <strong>{mode === 'sandbox' ? 'Sandbox' : 'Live GitHub'}</strong></span><span>Role <strong>{user.role}</strong></span></div>
        </section>
      </aside>
    </div>
    {mode === 'live' && user.role === 'ADMIN' && <section className="panel">
      <CardTitle icon={Users} title="User access">Assign repository access and reviewer roles to registered users.</CardTitle>
      {error && <p className="error body-pad">{error}</p>}
      {people.map(member => <AccessRow key={member.id} member={member} current={member.id === user.id} />)}
    </section>}
  </>;
}
