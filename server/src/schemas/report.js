import { z } from 'zod';

export const categories = ['BUG', 'FEATURE', 'DOCUMENTATION', 'QUESTION'];
export const priorities = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

export const reportSchema = z.strictObject({
  title: z.string().trim().min(1).max(120),
  summary: z.string().trim().min(1).max(3000),
  component: z.string().max(100),
  observed: z.string().max(1500),
  expected: z.string().max(1500),
  impact: z.string().max(500),
  category: z.enum(categories),
  evidence: z.array(z.string().min(1).max(300)).max(6),
  confidence: z.number().min(0).max(1),
});

export function redact(value) {
  return value.replace(/\b(?:gh[pousr]_[\w]{12,}|github_pat_[\w]{12,}|sk-[\w-]{12,}|AKIA[A-Z0-9]{16})\b/g, '[REDACTED]')
    .replace(/\b(?:Bearer\s+)[\w.-]{12,}/gi, 'Bearer [REDACTED]')
    .replace(/\b(password|secret|api[_ -]?key|token)(\s*[:=]\s*)[^\s,;]+/gi, '$1$2[REDACTED]');
}
