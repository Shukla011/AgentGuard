# AgentGuard

**Autonomous actions. Verifiable decisions.**

AgentGuard turns unstructured issue reports into GitHub issues. A language model proposes a structured report. An independent policy gateway checks repository permissions, schema validity, evidence, risk, and duplicates before any issue write. The decision explorer exposes each check, and reviewers can edit, approve, reject, retry, or compensate through the console.

## Run the sandbox

Use Node.js 22.13 or newer.

```sh
npm ci
npm run build
npm start
```

Open [AgentGuard on localhost](http://127.0.0.1:4173). The sandbox seeds six reports through the workflow engine, persists data in `.data/sandbox.json`, and uses a local issue provider. The top bar switches between Developer, Reviewer, Admin, and Viewer for rehearsal. Keep this mode on a trusted local machine. Set `SANDBOX_SEED=false` for an empty workspace.

For development, run `npm run dev` and `npm run dev:client` in separate terminals. Open the Vite URL it prints. To run a Docker sandbox, use `docker compose up --build`.

## Rehearse the demo

1. From **New request**, load **Valid bug** or enter a fresh report. Open the seven typed decisions and expand the provider readback.
2. Load **Needs review**. Open its approval and switch from Developer to Reviewer. Change the proposed category to Feature, edit the title or description, and approve.
3. Open the executed workflow. Select **Roll back issue**, then confirm closure. The issue and the compensation both remain in history.
4. Run **Provider timeout**. Select **Reconcile original action**. The sandbox finds the already-created issue and verifies the same issue number.
5. Run **Unauthorized**, then verify the audit chain under **Audit logs**. Open **Analytics** for the measured benchmark.

## Enable the live integrations

Copy [.env.example](.env.example) to `.env` and set `AGENTGUARD_MODE=live`.

- Use a MongoDB Atlas database or another MongoDB replica set with transactions.
- Set a random `JWT_SECRET` of at least 32 characters and a bootstrap admin email and strong password. Registered accounts start as Viewers. The admin can grant role and repository access in Settings.
- Set `OPENAI_API_KEY` and a model that supports structured output. Reports are redacted for common secret patterns and sent to the language model service in this mode.
- Set `GITHUB_REPOSITORY` to a dedicated test repository and use a server-side GitHub fine-grained token scoped to that repository with Issues write access. Enable Issues and ensure there are labels named `bug`, `enhancement`, `documentation`, `question`, and `priority:low`, `priority:medium`, `priority:high`, `priority:critical`.

The GitHub creation path checks that the required labels exist and verifies the issue through a readback. GitHub can omit labels when the credential lacks sufficient access. [GitHub Issues API](https://docs.github.com/en/rest/issues/issues?apiVersion=2022-11-28)

The included [Render Blueprint](render.yaml) runs the API and compiled console together. For a split deployment, use [vercel.json](vercel.json), set `VITE_API_URL` on Vercel to the Render API origin, and set `CLIENT_ORIGIN` on Render to the Vercel deployment origin. Only the public API origin belongs in a `VITE_` variable.

## Verify and evaluate

```sh
npm test
npm run evaluate
```

For the MongoDB integration test, set `QA_MONGO_URI` to a disposable replica set. The test creates its own database and uses substitute HTTP responses for OpenAI and GitHub. See the [test report](docs/TEST_REPORT.md) for measured results and limits.

| Blueprint requirement | Implementation |
| --- | --- |
| Complete issue workflow | React intake → Express → validation → provider → readback |
| Typed, inspectable decisions | [Seven types](docs/DECISION_MAP.md) with input, output, evidence, method, score, timestamp and validation |
| Appropriate model use | Strict JSON extraction and classification, with a separate deterministic execution gateway |
| Permissions and escalation | Repository allowlist, live RBAC, weighted confidence, independent reviewer approval |
| Safe external execution | GitHub Octokit, persisted action reservation, idempotency keys, issue marker and readback |
| Failure handling | Reconciliation for uncertain writes, retry for known rejections, compensating issue closure |
| Accountability | SHA-256 audit chain, decision explorer, approval history, and scoped audit access |
| Evidence | 22 default tests, an optional MongoDB integration test, and 36 labeled evaluation reports |
| Demo readiness | Sandbox scenarios and a [three-minute storyboard](docs/DEMO.md) |
| Hosting | Render and Vercel configuration prepared for a configured live deployment |

[Architecture](docs/ARCHITECTURE.md) · [API reference](docs/API_REFERENCE.md) · [Accountability](docs/ACCOUNTABILITY.md) · [Demo and submission](docs/DEMO.md)
