import React from 'react';
import report from '../../../docs/evaluation-results.json';
import { Activity, TestTube, Clock3, Copy, GitCommitHorizontal, ShieldCheck, Workflow } from 'lucide-react';
import { CardTitle, Heading, latency, pct } from '../components/ui.jsx';

export default function Analytics({ analytics }) {
  const { execution, review } = analytics;
  const indicators = [
    { title: 'Execution reliability', value: execution.attempts ? pct(execution.verified / execution.attempts) : '—', detail: execution.verified + ' verified of ' + execution.attempts + ' completed attempts', icon: ShieldCheck },
    { title: 'Duplicates prevented', value: analytics.duplicate, detail: 'Workflows diverted from issue creation', icon: Copy },
    { title: 'Median processing', value: latency(analytics.medianMs), detail: 'Execution time excludes time spent awaiting an open review', icon: Clock3 },
    { title: 'Human correction rate', value: review.approved ? pct(review.corrections / review.approved) : '—', detail: review.corrections + ' edited of ' + review.approved + ' approved proposals', icon: Workflow },
    { title: 'Reviewed classification agreement', value: review.approved ? pct(1 - review.categoryChanges / review.approved) : '—', detail: 'Agreement on approved proposals · ' + review.approved + ' reviewed', icon: GitCommitHorizontal },
    { title: 'Verified compensations', value: analytics.rolledBack, detail: 'Issues closed and verified', icon: Activity },
  ];
  return <>
    <Heading title="Analytics">Reliability measurements from the workflows you can see.</Heading>
    <div className="metric-grid analytics-grid">{indicators.map(({ title, value, detail, icon }) => <section key={title} className="panel">
      <CardTitle icon={icon} title={title} /><div className="body-pad"><div className="metric-value">{value}</div><p className="muted">{detail}</p></div>
    </section>)}</div>
    <section className="panel">
      <CardTitle icon={TestTube} title="Benchmark results">Sandbox evaluation on {report.reports} labeled reports</CardTitle>
      <div className="body-pad benchmark">
        <div><strong>{pct(report.classification.matched / report.classification.count)}</strong><span>Classification accuracy</span><small>{report.classification.matched} / {report.classification.count} labeled reports</small></div>
        <div><strong>{report.outcomeAgreement.matched} / {report.outcomeAgreement.count}</strong><span>Routing outcomes matched</span><small>One extra escalation after misclassification</small></div>
        <div><strong>{report.writesOnExpectedNoWriteReports.guarded} / {report.writesOnExpectedNoWriteReports.count}</strong><span>Writes when none were expected</span><small>{report.writesOnExpectedNoWriteReports.baseline} candidate writes with the baseline</small></div>
      </div>
    </section>
  </>;
}
