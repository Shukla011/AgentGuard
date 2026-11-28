import React, { useState } from 'react';
import { GitBranch, Plus, Search } from 'lucide-react';
import { CardTitle, Heading, statusInfo, WorkflowTable, workflowTitle } from '../components/ui.jsx';

export default function Workflows({ workflows }) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const results = workflows.filter(item => (!status || item.status === status)
    && (workflowTitle(item) + ' ' + item.repository + ' ' + item.id).toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <Heading title="Workflows" action={<a className="button primary" href="#/new"><Plus size={17} /> New request</a>}>
      Search reports, inspect decisions, and follow their execution state.
    </Heading>
    <section className="panel"><CardTitle icon={GitBranch} title="Workflow history">{results.length} of {workflows.length} workflows</CardTitle>
      <div className="filters"><label className="search"><Search size={15} /><input type="search" aria-label="Search workflows" placeholder="Search workflows…" value={query} onChange={event => setQuery(event.target.value)} /></label><select aria-label="Filter by status" value={status} onChange={event => setStatus(event.target.value)}>
        <option value="">All statuses</option>{Object.entries(statusInfo).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}
      </select></div>
      <WorkflowTable workflows={results} />
    </section>
  </>;
}
