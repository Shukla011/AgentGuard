# Architecture

```mermaid
flowchart LR
  UI[React operations console] --> API[Express API]
  API --> Scope[Identity and repository scope]
  Scope --> Interpret[Structured report interpreter]
  Interpret --> Validate[Zod and evidence checks]
  Validate --> Policy[Policy gateway]
  Policy --> Review[Independent review]
  Review --> Reserve[Persist execution reservation]
  Policy --> Reserve
  Reserve --> Provider[GitHub REST via Octokit]
  Provider --> Readback[Issue readback and reconciliation]
  API --> Store[(MongoDB)]
  Reserve --> Store
  Readback --> Store
  Store --> Audit[SHA-256 audit chain]
```

The interpreter receives redacted report text and returns proposal fields. Scope, target repository, execution routes, and credentials are resolved by the backend. The live interpreter makes one structured model request for extraction and classification. A separate sandbox interpreter supports credential-free interaction with fresh inputs.

MongoDB stores users, repositories, workflows, decisions, actions, approvals, and audit events. Unique indexes protect users, request keys, execution attempt keys, and audit sequence numbers. Write transactions acquire a revision document before reading the workspace and apply changed records together. This keeps action reservations, workflow transitions and audit records consistent across simultaneous API instances. The store is intended for a single, compact demonstration workspace. The snapshot approach and global write document limit throughput as history grows. [Mongoose transactions](https://mongoosejs.com/docs/transactions.html)

The sandbox uses a single-process store with atomic JSON replacement and a local issue provider. Sandbox mode disables the live adapters even when credential variables are present. Use one sandbox process per file.

## Lifecycle

```mermaid
stateDiagram-v2
    [*] --> ANALYZING
    ANALYZING --> BLOCKED
    ANALYZING --> NEEDS_CLARIFICATION
    ANALYZING --> DUPLICATE
    ANALYZING --> PENDING_REVIEW
    ANALYZING --> FAILED
    ANALYZING --> READY
    PENDING_REVIEW --> READY
    PENDING_REVIEW --> REJECTED
    READY --> EXECUTING
    EXECUTING --> EXECUTED
    EXECUTING --> DUPLICATE
    EXECUTING --> FAILED
    FAILED --> ANALYZING : analysis retry
    FAILED --> EXECUTING : safe retry or reconciliation
    EXECUTED --> ROLLING_BACK
    ROLLING_BACK --> EXECUTED : changed issue or rejected compensation
    ROLLING_BACK --> ROLLED_BACK
```

Provider calls happen outside database transactions. Each write claim is durable before the provider call. An active lease keeps parallel recovery workers from racing the original attempt. After an interruption and lease expiry, the retry endpoint can reconcile the original external operation.
