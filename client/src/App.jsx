import React, { useCallback, useEffect, useState } from 'react';
import { Activity, ChevronDown, ChevronRight, ClipboardCheck, GitBranch, History, LayoutDashboard, LogOut, Menu, Plus, Settings2, ShieldCheck, X } from 'lucide-react';
import { api, hasToken, setToken } from './services/api.js';
import Dashboard from './pages/Dashboard.jsx';
import SubmitRequest from './pages/SubmitRequest.jsx';
import Workflows from './pages/Workflows.jsx';
import WorkflowDetails from './pages/WorkflowDetails.jsx';
import ApprovalQueue from './pages/ApprovalQueue.jsx';
import AuditLogs from './pages/AuditLogs.jsx';
import Analytics from './pages/Analytics.jsx';
import Settings from './pages/Settings.jsx';

const navigation = [
  ['overview', 'Overview', LayoutDashboard], ['new', 'New request', Plus], ['workflows', 'Workflows', GitBranch],
  ['approvals', 'Approvals', ClipboardCheck], ['audit', 'Audit logs', History], ['analytics', 'Analytics', Activity],
  ['settings', 'Settings', Settings2],
];

function Brand() {
  return <a className="brand" href="#/overview"><span className="brand-mark"><ShieldCheck size={23} strokeWidth={2.4} /></span><span>AgentGuard<small>OPERATIONS CONSOLE</small></span></a>;
}

function Login({ signIn }) {
  const [register, setRegister] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setPending(true);
    setError('');
    const body = Object.fromEntries(new FormData(event.target));
    try { signIn(await api('/auth/' + (register ? 'register' : 'login'), { method: 'POST', body })); }
    catch (failure) { setError(failure.message); }
    finally { setPending(false); }
  }
  return <div className="login-shell"><section className="panel login"><Brand /><h1>{register ? 'Create your account' : 'Sign in to AgentGuard'}</h1>
    <form className="form" onSubmit={submit}><label>Email<input type="email" name="email" autoComplete="username" required /></label>
      <label>Password<input type="password" name="password" autoComplete={register ? 'new-password' : 'current-password'} minLength={12} required /></label>
      <button className="button primary" disabled={pending}>{register ? 'Register' : 'Sign in'}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form><button className="button quiet" onClick={() => { setRegister(!register); setError(''); }}>{register ? 'Back to sign in' : 'Create an account'}</button>
  </section></div>;
}

const getRoute = () => location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);

export default function App() {
  const [[page = 'overview', id], setRoute] = useState(getRoute);
  const [mode, setMode] = useState('');
  const [user, setUser] = useState(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [menu, setMenu] = useState(false);
  const [roleBusy, setRoleBusy] = useState(false);

  const signIn = useCallback(session => {
    setToken(session.token);
    setData(null);
    setUser(session.user);
    setError('');
  }, []);

  useEffect(() => {
    const navigate = () => { setRoute(getRoute()); setMenu(false); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, []);

  useEffect(() => {
    async function connect() {
      const health = await api('/health');
      setMode(health.mode);
      if (hasToken()) {
        try { setUser(await api('/me')); return; }
        catch (failure) { if (failure.status !== 401) throw failure; setToken(null); }
      }
      if (health.mode === 'sandbox') signIn(await api('/auth/demo', { method: 'POST', body: { role: 'DEVELOPER' } }));
    }
    connect().catch(failure => setError(failure.message));
  }, [signIn]);

  const refresh = useCallback(() => {
    const controller = new AbortController();
    Promise.all([api('/workflows'), api('/analytics'), api('/audit'), api('/repositories')])
      .then(([workflows, analytics, audit, repositories]) => {
        if (!controller.signal.aborted) { setData({ workflows, analytics, audit, repositories }); setError(''); }
      })
      .catch(failure => {
        if (controller.signal.aborted) return;
        if (failure.status === 401 && mode === 'live') { setToken(null); setUser(null); setData(null); }
        else setError(failure.message);
      });
    return () => controller.abort();
  }, [mode]);

  useEffect(() => {
    if (user) return refresh();
  }, [user, refresh]);

  async function changeRole(role) {
    setRoleBusy(true);
    try { signIn(await api('/auth/demo', { method: 'POST', body: { role } })); }
    catch (failure) { setError(failure.message); }
    finally { setRoleBusy(false); }
  }

  if (mode === 'live' && !user) return <Login signIn={signIn} />;
  const label = navigation.find(([key]) => key === page)?.[1] ?? 'Overview';
  const pending = data?.workflows.filter(item => item.status === 'PENDING_REVIEW').length ?? 0;
  const shared = data ? { ...data, mode, user, refresh } : null;
  const pages = shared && {
    overview: <Dashboard {...shared} />,
    new: <SubmitRequest {...shared} />,
    workflows: id ? <WorkflowDetails key={id + user.id} id={id} user={user} refresh={refresh} /> : <Workflows {...shared} />,
    approvals: <ApprovalQueue key={user.id} id={id} {...shared} />,
    audit: <AuditLogs entries={data.audit} workflows={data.workflows} />,
    analytics: <Analytics analytics={data.analytics} />,
    settings: <Settings {...shared} />,
  };
  return <div className="app-shell">
    <a href="#main" className="skip" onClick={event => { event.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>
    {menu && <button className="overlay" aria-label="Close navigation" onClick={() => setMenu(false)} />}
    <aside className={'sidebar' + (menu ? ' menu-open' : '')}>
      <div className="brand-row"><Brand /><button className="icon-button mobile-only" onClick={() => setMenu(false)} aria-label="Close navigation"><X size={20} /></button></div>
      <div className="sidebar-content"><p className="nav-label">Workspace</p>
        <nav aria-label="Workspace">
          {navigation.map(([key, name, Icon]) => <a key={key} href={'#/' + key} aria-current={page === key ? 'page' : undefined}>
            <Icon size={17} strokeWidth={1.75} /><span>{name}</span>{key === 'approvals' && pending > 0 && <small>{pending}</small>}
          </a>)}
        </nav>
      </div>
      <div className="sidebar-bottom">
        <div className="system"><span className="system-dot" />{mode ? 'System operational' : 'Connecting…'}</div>
        {user && <div className="account"><span className="avatar">{user.role[0]}</span><span><strong className="capitalize">{user.role.toLowerCase()}</strong><small>{mode === 'sandbox' ? 'Sandbox workspace' : user.email}</small></span>
          {mode === 'live' && <button className="icon-button" aria-label="Sign out" onClick={() => { setToken(null); setUser(null); setData(null); }}><LogOut size={15} /></button>}
        </div>}
      </div>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <div className="breadcrumb"><button className="icon-button mobile-only" onClick={() => setMenu(true)} aria-label="Open navigation"><Menu size={20} /></button><span>Workspace</span><ChevronRight size={13} /><strong>{label}</strong>{page === 'workflows' && id && <><ChevronRight size={13} /><strong>Decisions</strong></>}</div>
        <div className="top-actions">{mode && <span className={'environment-tag ' + mode}><i />{mode === 'sandbox' ? 'Sandbox' : 'Live GitHub'}</span>}
          {mode === 'sandbox' && user && <label className="role-select"><select aria-label="Sandbox role" title="Switch sandbox role" value={user.role} disabled={roleBusy} onChange={event => changeRole(event.target.value)}>
            {['DEVELOPER', 'REVIEWER', 'ADMIN', 'VIEWER'].map(role => <option key={role} value={role}>{role[0] + role.slice(1).toLowerCase()}</option>)}
          </select><ChevronDown size={13} /></label>}
        </div>
      </header>
      <main id="main" tabIndex={-1} className="main">
        {error && <p className="error" role="alert">{error}</p>}
        {pages ? pages[page] ?? pages.overview : !error && <p className="notice" role="status">Loading workspace…</p>}
      </main>
    </div>
  </div>;
}
