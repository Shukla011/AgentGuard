const sampleReports = [
  ['editor', 'The editor crashes when opening a note with a long title. The rest of the workspace remains responsive.'],
  ['search', 'Add support for saved search filters so workspace members can reuse their weekly triage queries.'],
  ['billing', 'The billing documentation tutorial shows a retired invoice screen. Please update the screenshots for the current layout.'],
  ['stale', 'Could the login maybe keep me signed in?'],
  ['outside', 'The checkout dashboard freezes whenever a payment is selected after opening a second workspace tab.', 'external/private-repo'],
  ['duplicate', 'The editor crashes when opening a note with a long title. The rest of the workspace remains responsive.'],
];

export async function seedSandbox(store, orchestrator, repository) {
  const developer = (await store.read()).users.find(user => user.id === 'sandbox-developer');
  for (const [name, report, target = repository] of sampleReports) {
    await orchestrator.submit(developer, { report, repository: target, idempotencyKey: 'example-' + name });
  }
}
