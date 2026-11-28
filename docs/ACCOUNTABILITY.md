# Accountability and recovery

## Permissions

| Action | Viewer | Developer | Reviewer | Admin |
| --- | --- | --- | --- | --- |
| View permitted workflows | Yes | Yes | Yes | Yes |
| Submit requests |  | Yes | Yes | Yes |
| Approve someone else's request |  |  | Yes | Yes |
| Close a verified issue through rollback |  |  | Yes | Yes |
| Grant repository access |  |  |  | Yes |

A repository grant is required. Developers see their own requests in live mode. Viewers and reviewers can see permitted repository workflows. Authenticated users can see their own denied intake if it was outside their scope. Own submissions cannot be approved or rejected by the same identity.

## Untrusted report text

The model receives one structured extraction assignment and has no tools. It cannot name a new execution target, issue action, credential, or permission. Zod validates the response and exact report excerpts support the confidence calculation. Intentionally unsupported instructions trigger early denial when identified. The deterministic API allowlist applies even when wording bypasses that pattern check. Redaction covers common key formats and secret assignments. Reports should omit credentials and confidential material that is irrelevant to the issue.

## Idempotency and recovery

Request keys are unique per actor. A repeated key with different input returns a conflict. The execution gate also checks matching in-flight proposals. Each created issue has a workflow marker appended to its body.

- **Known rejection** permits a retry with a fresh duplicate check.
- **Uncertain write** permits reconciliation only. GitHub's issue list is scanned in creation order for the workflow marker within a bounded window. An unresolved lookup stays failed and can be checked again.
- **Compensation** checks issue ownership, title, body, labels, comments, state and last modification before closing. The system verifies the closure. GitHub does not expose an atomic conditional close through this adapter, so a change between the preflight read and close is still possible.
- **Duplicate detection** uses exact title equality or token similarity in a recent list of up to 100 GitHub issues before each write. It may miss paraphrases or older issues. Reconciliation separately scans up to ten pages.

If a GitHub credential can create issues but GitHub declines requested labels, the readback records an unverified write. Resolve the repository permission or existing issue state before reconciling.

## Audit integrity

Each event includes a sequence number, the previous digest, and a SHA-256 hash of its canonical persisted fields. Workflow and audit updates share the same commit. Verification detects edits and broken linkage in the available chain. An external checkpoint is needed to detect a fully rewritten chain or removal of its tail. API users have read and verify access within scope.
