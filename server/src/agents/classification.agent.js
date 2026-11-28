export function classify(text) {
  if (/\b(docs|documentation|readme|guide|tutorial|help page|typo|spelling)\b/i.test(text)) return 'DOCUMENTATION';
  if (/\b(add|introduce|support for|feature request|would like|wish|ability to)\b/i.test(text)) return 'FEATURE';
  if (/\b(crash\w*|fail\w*|broken|error|blank|freeze\w*|froze|wrong|missing|loses?|lost|bug|vanish\w*|hang\w*|stops?|incorrect|overwrit\w*|duplicat\w*|cuts? off|closes? .*without warning|times? out|truncat\w*|disappear\w*|returns? (?:a )?(?:4|5)\d\d)\b/i.test(text)) return 'BUG';
  return 'QUESTION';
}
