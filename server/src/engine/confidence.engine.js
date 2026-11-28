export const weights = {
  model: 0.30, completeness: 0.25, schema: 0.20, evidence: 0.15, context: 0.10,
};
export const confidenceScore = signals => Number(
  Object.entries(weights).reduce((sum, [key, weight]) => sum + weight * signals[key], 0).toFixed(4),
);

export function assessConfidence(report, input, topics) {
  const words = input.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const substantive = words.length >= 10;
  const completeness = [Boolean(report.title), substantive, report.category !== 'BUG' || Boolean(report.observed), report.category !== 'QUESTION' || Boolean(report.component)]
    .filter(Boolean).length / 4;
  const evidence = report.evidence.filter(quote => input.includes(quote)).length / Math.max(1, report.evidence.length);
  const context = topics.some(topic => words.includes(topic.toLowerCase())) ? 1 : substantive ? 0.65 : 0.25;
  const signals = { model: report.confidence, completeness, schema: 1, evidence, context };
  return { signals, score: confidenceScore(signals) };
}
