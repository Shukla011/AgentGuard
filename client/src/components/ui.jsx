import React from 'react';
import { ArrowUpRight, Ban, CircleCheck, CircleHelp, ClipboardList, Clock3, Copy, Hourglass, RotateCcw, TriangleAlert } from 'lucide-react';

export const statusInfo = {
  EXECUTED: ['Executed', 'green', CircleCheck],
  PENDING_REVIEW: ['In review', 'amber', Clock3],
  NEEDS_CLARIFICATION: ['Clarification', 'amber', CircleHelp],
  DUPLICATE: ['Duplicate', 'blue', Copy],
  BLOCKED: ['Blocked', 'red', Ban],
  FAILED: ['Failed', 'red', TriangleAlert],
  ROLLED_BACK: ['Rolled back', 'blue', RotateCcw],
  REJECTED: ['Rejected', 'red', Ban],
  ANALYZING: ['Analyzing', 'neutral', Hourglass],
  READY: ['Ready', 'neutral', Hourglass],
  EXECUTING: ['Executing', 'neutral', Hourglass],
  ROLLING_BACK: ['Compensating', 'neutral', Hourglass],
};

export function Status({ value }) {
  const [label, color, Icon] = statusInfo[value] ?? [value, 'neutral', Clock3];
  return <span className={'status ' + color}><Icon size={13} aria-hidden="true" />{label}</span>;
}

export function Heading({ title, children, action }) {
  return <div className="page-heading"><div><h1>{title}</h1>{children && <p>{children}</p>}</div>{action}</div>;
}

export function CardTitle({ icon: Icon, title, children, action }) {
  return <div className="card-heading"><div><h2>{Icon && <Icon size={17} aria-hidden="true" />}{title}</h2>{children && <p>{children}</p>}</div>{action}</div>;
}

export function Empty({ children }) {
  return <div className="empty"><ClipboardList size={23} aria-hidden="true" /><p>{children}</p></div>;
}

export const shortId = id => 'WF-' + id.slice(0, 6).toUpperCase();
export const workflowTitle = workflow => workflow.title || workflow.input.split(/[.\n]/)[0].slice(0, 100);
export const date = value => new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value));
export const pct = value => Math.round(value * 100) + '%';
export const latency = value => value == null ? '—' : value < 1000 ? Math.round(value) + ' ms' : (value / 1000).toFixed(2) + ' s';

export function WorkflowTable({ workflows, base = false }) {
  if (!workflows.length) return <Empty>There are no workflows to display.</Empty>;
  return <div className="table-scroll"><table>
    <thead><tr><th>Workflow</th><th>Status</th><th>Category</th><th>Confidence</th><th>{base ? 'Submitted' : 'Updated'}</th><th><span className="sr-only">Open</span></th></tr></thead>
    <tbody>{workflows.map(item => <tr key={item.id}>
      <td><a className="table-title" href={'#/workflows/' + item.id}>{workflowTitle(item)}</a><span className="mono secondary">{shortId(item.id)} <span className="gap-dot">·</span> {item.repository}</span></td>
      <td><Status value={item.status} /></td><td className="muted capitalize">{item.category?.toLowerCase() ?? '—'}</td>
      <td className="mono">{item.confidence ? pct(item.confidence.score) : '—'}</td>
      <td className="muted nowrap">{date(base ? item.createdAt : item.updatedAt)}</td>
      <td><a className="icon-button" aria-label={'Open ' + workflowTitle(item)} href={'#/workflows/' + item.id}><ArrowUpRight size={16} /></a></td>
    </tr>)}</tbody>
  </table></div>;
}
