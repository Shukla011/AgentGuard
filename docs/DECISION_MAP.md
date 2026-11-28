# Decision map

Every record stores its type, method, position, timestamp, input, output, evidence, confidence when applicable, and validation status. A missing or inapplicable stage records `SKIPPED`. Independent reviews and provider recovery append decisions to the same workflow.

| Type | Method | Observable result |
| --- | --- | --- |
| Extraction | LLM structured schema or sandbox heuristic | Title, summary, affected component, behavior, impact and quoted evidence |
| Classification | Same structured proposal | Bug, Feature, Documentation, or Question |
| Scoring | Deterministic severity rules | Priority and the rule used |
| Similarity | Normalized title token Jaccard similarity | Best match, score, and existing issue reference |
| Authorization | Repository allowlist and RBAC | Repository and action scope, user role, and result |
| Routing | Deterministic policy or reviewer judgment | Execute, clarify, review, avoid a duplicate, or block |
| Verification | Policy check or provider readback | External result, explicit skip, or verifiable error details |

## Confidence

| Signal | Weight |
| --- | ---: |
| Model estimate | 30% |
| Required-field completeness | 25% |
| Schema validation | 20% |
| Evidence consistency | 15% |
| Repository context | 10% |

A score below 60% asks for clarification. A score from 60% up to 85% goes to a reviewer. Automatic execution starts at 85% with a valid schema, at least 80% evidence consistency, authorization, no matching issue, and low-risk routing. Critical-impact reports require review if sufficient information is available. The Settings simulator uses the same calculation and policy routing. These weights are heuristics.
