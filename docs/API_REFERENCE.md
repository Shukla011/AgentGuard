# API reference

Requests and responses use JSON except some generic HTTP errors. Protected routes require `Authorization: Bearer TOKEN`. Tokens are signed with HS256 and expire after eight hours.

| Method | Path | Body or behavior |
| --- | --- | --- |
| GET | /api/health | Service status and mode |
| POST | /api/auth/register | `email`, `password` |
| POST | /api/auth/login | `email`, `password` |
| POST | /api/auth/demo | `role`, local sandbox only |
| GET | /api/me | Current identity |
| GET | /api/repositories | Authorized repositories |
| GET | /api/users | Admin only, users and current repository access |
| PATCH | /api/users/:id | Admin only, `role` and `repositoryAccess` |
| POST | /api/workflows | `repository`, `report`, `idempotencyKey`, optional sandbox `scenario` |
| GET | /api/workflows | Visible workflow list |
| GET | /api/workflows/:id | Visible workflow |
| GET | /api/workflows/:id/decisions | Chronological typed decisions |
| GET | /api/workflows/:id/actions | Provider attempts |
| POST | /api/workflows/:id/approve | `title`, `body`, `category`, `priority` |
| POST | /api/workflows/:id/reject | `reason` |
| POST | /api/workflows/:id/retry | Resume analysis, retry a definite rejection, or reconcile an uncertain operation |
| POST | /api/workflows/:id/rollback | Compensate for a verified issue creation |
| GET | /api/audit | Scoped audit history |
| GET | /api/audit/verify | Audit verification |
| GET | /api/analytics | Metrics for visible workflows |

A new submission returns HTTP 201 and the current workflow. Retrying an identical request key returns HTTP 200 and the existing workflow. HTTP 400 denotes invalid input, HTTP 401 requires authentication, HTTP 403 denotes insufficient permission, and HTTP 409 denotes a state or idempotency conflict. Failed or policy-blocked workflow outcomes are represented in the workflow status.
