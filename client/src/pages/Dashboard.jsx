import React, { useState } from 'react';
import { Activity, ArrowDownRight, ArrowRight, Ban, CircleCheck, ClipboardCheck, GitBranch, Plus, Radar, ShieldCheck } from 'lucide-react';
import { CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, AreaChart, Area } from 'recharts';
import { CardTitle, Empty, Heading, Status, WorkflowTable, latency, workflowTitle } from '../components/ui.jsx';

function plotData(workflows, range) {
  const now = new Date();
  return Array.from({ length: range }, (_, index) => {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() + index - range + 1);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    const rows = workflows.filter(item => {
      const timestamp = Date.parse(item.createdAt);
      return timestamp >= start.getTime() && timestamp < end.getTime();
    });
    return {
      day: new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(start),
      workflows: rows.length, executed: rows.filter(item => ['EXECUTED', 'ROLLED_BACK'].includes(item.status)).length,
    };
  });
}

export default function Dashboard({ workflows, analytics, audit }) {
  const [range, setRange] = useState(7);
  const stats = [
    { label: 'Total workflows', value: analytics.total, icon: GitBranch, color: 'green', description: 'All reports received' },
    { label: 'Executed', value: analytics.executed, icon: CircleCheck, color: 'green', description: 'Verified issue creations' },
    { label: 'Human escalations', value: analytics.escalated, icon: ClipboardCheck, color: 'amber', description: 'Sent for independent review' },
    { label: 'Blocked / failed', value: analytics.blocked + analytics.failed, icon: Ban, color: 'red', description: analytics.blocked + ' blocked · ' + analytics.failed + ' failed' },
  ];
  return <>
    <Heading title="Agent overview" action={<a className="button primary" href="#/new"><Plus size={17} /> New request</a>}>
      Monitor issue triage, policy decisions, and the actions your agent takes.
    </Heading>
    <div className="metric-grid">
      {stats.map(({ label, value, icon: Icon, color, description }) => <section className="panel metric" key={label}>
        <div className="metric-top"><span className={'metric-icon ' + color}><Icon size={18} /></span><span>{label}</span></div>
        <div className="metric-value">{value}</div><div className="muted">{description}</div>
      </section>)}
    </div>
    <div className="overview-grid">
      <section className="panel chart-panel">
        <CardTitle icon={Activity} title="Workflow activity" action={<select aria-label="Activity period" value={range} onChange={event => setRange(Number(event.target.value))}><option value={7}>Last 7 days</option><option value={14}>Last 14 days</option><option value={30}>Last 30 days</option></select>}>
          Incoming reports and verified executions
        </CardTitle>
        <div className="chart">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={plotData(workflows, range)} margin={{ left: -28, right: 12, top: 12, bottom: 2 }}>
              <defs><linearGradient id="workflow-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#b5ed77" stopOpacity={0.24}/><stop offset="100%" stopColor="#b5ed77" stopOpacity={0.01}/></linearGradient></defs>
              <CartesianGrid vertical={false} stroke="#2b322b" strokeDasharray="3 5" />
              <XAxis dataKey="day" stroke="#859087" fontSize={10} tickLine={false} axisLine={false} minTickGap={12} tickMargin={10} />
              <YAxis stroke="#859087" fontSize={10} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip contentStyle={{ background: '#1c221d', border: '1px solid #384237', borderRadius: 8 }} />
              <Area type="monotone" dataKey="workflows" name="Workflows" stroke="#c0f47e" strokeWidth={2} fill="url(#workflow-fill)" />
              <Area type="monotone" dataKey="executed" name="Executed" stroke="#85a89b" strokeWidth={1.5} strokeDasharray="5 4" fill="transparent" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <div className="chart-footer"><span><i className="chart-key" /> Workflows</span><span><i className="chart-key other" /> Executed</span><span className="chart-average"><ArrowDownRight size={14} /> Avg. processing <strong>{latency(analytics.averageMs)}</strong></span></div>
      </section>
      <section className="panel decisions-panel">
        <CardTitle icon={Radar} title="Recent decisions" action={<a className="icon-button" href="#/workflows" aria-label="View workflows"><ArrowRight size={17} /></a>}>Latest workflow outcomes</CardTitle>
        {workflows.length ? <div className="decision-list">{workflows.slice(0, 4).map(item => <a href={'#/workflows/' + item.id} key={item.id}>
          <span className="decision-title">{workflowTitle(item)}</span><Status value={item.status} />
        </a>)}</div> : <Empty>Decision activity appears after your first report.</Empty>}
        <div className="gateway-note"><ShieldCheck size={17} /><span>Audit trail active</span><span className="mono">{audit.length} records</span></div>
      </section>
    </div>
    <section className="panel"><CardTitle icon={GitBranch} title="Recent workflows" action={<a className="button quiet" href="#/workflows">View all <ArrowRight size={15} /></a>}>Track reports from intake through verification.</CardTitle>
      <WorkflowTable workflows={workflows.slice(0, 5)} base />
    </section>
  </>;
}
