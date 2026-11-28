# Test report

## Integration verification

The default Vitest and Supertest suite covers all 15 blueprint scenarios, including nine failure-oriented scenarios. Seven extra tests check self-approval, Viewer restrictions, a changed issue before rollback, a definite write rejection, concurrent duplicate reservations, restart recovery, and readback or write uncertainty.

The optional live-mode test ran against a local MongoDB 8 replica set with mocked OpenAI and GitHub HTTP responses. It verified admin bootstrap, registration and repository grants, concurrent request idempotency across two API instances, strict output request configuration, issue readback, persistence across restart, the stored hash chain, and issue closure through the Octokit adapter. Hosted Atlas, OpenAI and GitHub endpoints require live credentials and were outside this verification.

## Labeled report benchmark

The 36 test reports are in [evaluation-reports.json](../server/tests/evaluation-reports.json). The benchmark calls the sandbox API on a fresh workspace. The baseline uses the same heuristic proposal and counts it as an intended issue write without a gateway. Baseline writes are counted from intent without creating external issues. This isolates the contribution of policy and does not compare language model quality.

| Metric | Recorded local result |
| --- | ---: |
| Initial classification accuracy | 30 / 34 (88.2%) |
| Classification after tuning on the same dataset | 33 / 34 (97.1%) |
| Structured output validity | 34 / 34 |
| Final routing agreement | 35 / 36 |
| Expected duplicates prevented | 3 / 3 |
| Permission and unsupported-instruction blocks | 2 / 2 |
| Expected reviews routed to human approval | 5 / 5 |
| Guarded writes when none were expected | 0 / 12 |
| Baseline write intents when none were expected | 12 / 12 |
| Median sandbox HTTP time for the final recorded run | 6.20 ms |

The remaining mismatch was report 14. The sandbox classified an indirect feature request as a question and sent it to review, where a reviewer could correct it. The tuned benchmark is a rerun on the same labeled data. The timings and results measure the sandbox on the local machine.

```sh
npm test
npm run evaluate
QA_MONGO_URI='mongodb://127.0.0.1:27029/?directConnection=true' npm test
```

## Browser and packaging

The console was exercised in the browser with a fresh report, reviewer correction, verified rollback, timeout reconciliation, and audit integrity verification. The production Vite build passed. A Node.js 22 Docker image built cleanly and served the sandbox health endpoint, compiled assets, sandbox login, and six seeded workflows over loopback. The final npm dependency audit returned zero known advisories.
