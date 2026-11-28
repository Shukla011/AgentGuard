import { classify } from './classification.agent.js';

export function extract(input) {
  const sentences = input.match(/[^.!?\n]+[.!?]?(?=\s|$)|\S+/g)?.map(line => line.trim()).filter(Boolean) ?? [input];
  const category = classify(input);
  const usefulLength = input.split(/\s+/).length;
  const component = input.match(/\b(dashboard|billing|login|profile|settings|search|export|notifications|checkout|reports|workspace|editor|API|documentation)\b/i)?.[0] ?? '';
  const confidence = usefulLength < 5 ? 0.2 : category === 'QUESTION' ? 0.42 : usefulLength >= 12 ? 0.96 : 0.59;
  return {
    title: (sentences[0] || input).slice(0, 120),
    summary: input.slice(0, 3000),
    component,
    observed: category === 'BUG' ? input.slice(0, 1500) : '',
    expected: sentences.find(line => /\b(should|expected|instead)\b/i.test(line))?.slice(0, 1500) ?? '',
    impact: sentences.find(line => /\b(all users|every time|production|data loss|outage|blocks?)\b/i.test(line))?.slice(0, 500) ?? '',
    category,
    evidence: sentences.slice(0, 3).map(line => line.slice(0, 300)),
    confidence,
  };
}
