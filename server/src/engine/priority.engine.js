export function scorePriority(input, category) {
  if (category !== 'BUG') return { priority: 'LOW', rule: 'Non-bug requests default to low priority.' };
  if (/\b(data loss|production outage|all data (?:is )?lost|data corruption)\b/i.test(input)) {
    return { priority: 'CRITICAL', rule: 'The report describes data loss, corruption, or a production outage.' };
  }
  if (/\b(all users|every time|blocks? checkout|blocks? login|production)\b/i.test(input)) {
    return { priority: 'HIGH', rule: 'The report describes broad impact, a repeatable failure, or a production issue.' };
  }
  return { priority: 'MEDIUM', rule: 'A reported defect defaults to medium priority.' };
}
