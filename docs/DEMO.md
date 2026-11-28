# AgentGuard demo and submission

## Three-minute recording script

| Time | On screen | Narration |
| --- | --- | --- |
| 0:00–0:20 | Overview | “Issue triage involves judgment, permission, and consequences. AgentGuard makes each step visible.” |
| 0:20–0:50 | New request and verified issue | Enter a fresh report. In live mode, open the GitHub issue and show the labels it received. |
| 0:50–1:15 | Decision explorer | Open the exact quoted evidence, the permission result, the routing decision, and the provider readback. |
| 1:15–1:40 | Approval queue | Load the ambiguous example in the sandbox. Switch to a separate reviewer and change Question to Feature. |
| 1:40–2:05 | Block and timeout | Run the unauthorized repository example. Reconcile the timeout example and show that the existing issue number is reused. |
| 2:05–2:30 | Recovery | Approve the corrected issue, then roll it back. Open the compensating readback and verify the audit chain. |
| 2:30–2:50 | Analytics | Show the 36-report benchmark and the one remaining classification miss that went to review. |
| 2:50–3:00 | Decision explorer | “The agent can propose. The gateway decides. A reviewer can inspect and correct the result.” |

A fresh report to try is “When I switch the dashboard timezone to Kathmandu and export my quarterly results, the last row disappears from the CSV. It happens after each export, but the dashboard view still shows the row.”

## Submission description

AgentGuard transforms unstructured software reports into actionable GitHub issues with a structured AI proposal and a separate execution gateway. Every workflow records seven types of decision, including extraction, classification, permissions, routing and verification. When evidence is weak or risk is high, a reviewer can inspect and correct a proposal before it reaches GitHub. The recovery path reconciles uncertain writes and supports closing a verified issue while retaining its history. A hash-chained audit trail and measured sandbox benchmark show how the workflow handled successes and failures.

**Track:** Agent Infrastructure

**Secondary relevance:** Opportunity & Work

## Submission assets

- Source, deployment definitions, architecture, decision map, accountability policy, API reference, test report, dataset, and demo script are in this workspace.
- A public source repository, deployed URLs, live GitHub issue, final recording, and team member details depend on the submission destination, credentials, and participant information.
