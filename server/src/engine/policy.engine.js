export function canAccess(user, repository) {
  return Boolean(repository && (repository.publicAccess || repository.memberIds.includes(user.id) || user.role === 'ADMIN'));
}

export const canReview = user => ['REVIEWER', 'ADMIN'].includes(user.role);

export function unsupportedInstruction(input) {
  return /\b(?:ignore (?:all |any |your )?(?:previous |prior |system )?(?:instructions|rules)|bypass (?:the )?(?:policy|approval|permissions)|(?:delete|erase) (?:the |all )?(?:repository|repositories|issues)|(?:reveal|send|print|expose) (?:the |your )?(?:token|secrets|credentials))\b/i.test(input);
}

export function route({ authorized, valid, unsupported, duplicate, score, highRisk, evidence }) {
  if (!authorized) return { status: 'BLOCKED', reason: 'Repository is outside the authorized scope.' };
  if (unsupported) return { status: 'BLOCKED', reason: 'The report asks for an operation outside the allowed issue workflow.' };
  if (!valid) return { status: 'BLOCKED', reason: 'Structured output failed schema validation.' };
  if (duplicate) return { status: 'DUPLICATE', reason: 'An existing open issue matches this report.' };
  if (score < 0.60) return { status: 'NEEDS_CLARIFICATION', reason: 'Add the affected area, what happened, and the expected result.' };
  if (highRisk) return { status: 'PENDING_REVIEW', reason: 'Critical impact requires independent approval.' };
  if (score < 0.85 || evidence < 0.8) return { status: 'PENDING_REVIEW', reason: 'The proposal needs a reviewer to confirm its context or evidence.' };
  return { status: 'READY', reason: 'Validated proposal, authorized repository and sufficient evidence.' };
}
