const stop = new Set('a an the in on at of for from to with when that this it is are and or every user users after during while trying then'.split(' '));
function terms(input) {
  return new Set((input.toLowerCase().match(/[a-z0-9]+/g) ?? [])
    .filter(word => !stop.has(word))
    .map(word => word.replace(/(?:ing|es|s)$/, '')));
}

export function detectDuplicate(report, issues) {
  const proposal = terms(report.title);
  let best = { matched: false, score: 0, issue: null };
  for (const issue of issues) {
    const existing = terms(issue.title);
    const shared = [...existing].filter(term => proposal.has(term)).length;
    const score = shared / Math.max(1, new Set([...proposal, ...existing]).size);
    if (score > best.score) {
      best = {
        matched: (score >= 0.67 && shared >= 3) || issue.title.toLowerCase() === report.title.toLowerCase(),
        score: Number(score.toFixed(3)),
        issue: { number: issue.number, title: issue.title, url: issue.url },
      };
    }
  }
  return best;
}
