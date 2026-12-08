# API Design: Conventions and Endpoint Catalogue

> **Status:** Health, auth, users, properties, units and checkpoints are implemented
> (Phase 2), and visitors and visits (everything except check-in, check-out and deny) in
> Phase 3. The live OpenAPI document, generated from the same Zod schemas that validate
> requests, is the authoritative reference: Swagger UI at `/api/docs`, JSON at
> `/api/v1/openapi.json`. Everything else in the catalogue arrives in later phases.
> The Phase 2 implementation notes at the end list the differences from this design.

## 1. Conventions

### Base path & versioning
All endpoints live under **`/api/v1`**. A breaking change would introduce `/api/v2` alongside
it, so existing mobile app installs (which can't be force-updated instantly) keep working.

### Resource naming
Plural nouns (`/visits`, `/visitors`) and kebab-case (`/visitor-restrictions`). Nesting goes
at most one level deep, and only where the child can't exist without the parent
(`/properties/:id/units`).

**State transitions are sub-resource actions** (`POST /visits/:id/check-in`), not a
`PATCH {status}`. Each transition has its own rules, its own permissions and its own audit
record. A generic status PATCH would push all of that into one ambiguous endpoint and make it
easy to skip a rule.

### Success responses
```json
{ "data": { "id": "…", "status": "CHECKED_IN" } }
{ "data": [ … ], "meta": { "page": 1, "pageSize": 20, "total": 134, "totalPages": 7 } }
```
Wrapping in `data` leaves room for `meta` without breaking clients.

### Error responses (every error, every endpoint)
```json
{
  "error": {
    "code": "VISIT_ALREADY_CHECKED_IN",
    "message": "This visit is already checked in.",
    "details": null,
    "requestId": "c0a8017e-…"
  }
}
```
Validation errors put field-level problems in `details`:
`[{ "path": "expectedArrivalAt", "message": "Invalid datetime" }]`. Clients branch on `code`,
never on `message`. Codes are exported from `packages/shared`.

### Status codes

| Code | When |
|---|---|
| 200 | Successful read, or an action that returns the updated resource |
| 201 | Resource created (with the body containing it) |
| 204 | Success with no body (logout) |
| 400 | `VALIDATION_ERROR`: malformed or invalid input |
| 401 | `UNAUTHENTICATED`, `TOKEN_EXPIRED`, `INVALID_CREDENTIALS`, `REFRESH_TOKEN_REUSED` |
| 403 | `FORBIDDEN`: authenticated, but the role may not use this endpoint at all |
| 404 | `NOT_FOUND`: also returned for resources outside the caller's property or ownership scope |
| 409 | State conflicts: `VISIT_ALREADY_CHECKED_IN`, `VISIT_NOT_CHECKED_IN`, `GATE_ALREADY_OPEN`, `GATE_BUSY`, `GATE_IN_ERROR`, `EMAIL_TAKEN`, `DUPLICATE_ACTIVE_VISIT` |
| 422 | Business rule refused a well-formed request: `PASS_EXPIRED`, `PASS_REVOKED`, `PASS_NOT_YET_VALID`, `VISITOR_BLOCKED`, `GATE_NOT_PRESENT` |
| 429 | `RATE_LIMITED` (with a `Retry-After` header) |
| 500 | `INTERNAL_ERROR`: generic message. Details appear only in the logs, found by `requestId`. |
| 503 | `/health/ready` when the DB is unreachable |

**Why does `POST /passes/verify` return 200 even when the verdict is "denied"?** Verification
is a *question* ("may this pass enter?"), and "no, it's expired" is a correct answer, not a
failed request. The guard app renders the verdict. **`POST /visits/:id/check-in`**, by
contrast, is a *command*. If the pass has expired, the command cannot be carried out, so it
returns 422 `PASS_EXPIRED`.

### Pagination, filtering, sorting
`?page=1&pageSize=20` (max 100) `&sort=createdAt:desc` `&search=…` `&status=CHECKED_IN` `&propertyId=…` `&from=ISO&to=ISO`.
Allowed `sort` fields are whitelisted per endpoint, so a caller can never sort by an arbitrary
column.

### Dates
ISO-8601 with an offset in both requests and responses (`2026-12-02T09:30:00Z`). "Today"
filters are calculated server-side in the property's time zone.

### Headers
- Request: `Authorization: Bearer <jwt>`, `Content-Type: application/json`, optional
  `X-Request-Id`.
- Response: `X-Request-Id`, `RateLimit-*` (draft-7 standard headers), and helmet's security
  headers.

## 2. Endpoint catalogue

Legend: **A** = ADMIN, **G** = GUARD (scoped to assigned properties), **R** = RESIDENT
(scoped to own unit and hosted visits), **—** = public.

### Health
| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/health/live` | — | Process is up (no DB). Used by restart decisions. |
| GET | `/health/ready` | — | DB reachable (`SELECT 1`). Used by deploy checks and Compose health checks. |

### Auth
| Method | Path | Roles | Purpose |
|---|---|---|---|
| POST | `/auth/login` | — | `{ email, password, client: "web"\|"mobile" }` → access token. The refresh token goes in a cookie (web) or the body (mobile). Rate-limited. |
| POST | `/auth/refresh` | — | Rotate the refresh token (cookie or body). Origin-checked for cookies. Rate-limited. |
| POST | `/auth/logout` | A G R | Revoke the current session family. 204. |
| POST | `/auth/logout-all` | A G R | Revoke all of the user's sessions. 204. |
| GET | `/auth/me` | A G R | Current user, role, unit and assigned properties. |
| POST | `/auth/change-password` | A G R | Requires the current password. Revokes the other sessions. |

### Users
| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/users` | A | List with `role`, `isActive`, `search` and `propertyId` filters |
| POST | `/users` | A | Create a user (admin sets the initial password) |
| GET | `/users/:id` | A | |
| PATCH | `/users/:id` | A | Name, phone, role, unit, `isActive`. Deactivating revokes the user's sessions. |
| PUT | `/users/:id/property-assignments` | A | Replace a guard's assigned properties `{ propertyIds: [] }` |

### Properties, units, checkpoints
| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/properties` | A G R | A: all. G: assigned. R: own property. |
| POST | `/properties` | A | |
| GET / PATCH | `/properties/:id` | A (G/R read, scoped) | |
| GET | `/properties/:propertyId/units` | A G R | R sees only their own unit |
| POST | `/properties/:propertyId/units` | A | |
| PATCH | `/units/:id` | A | |
| GET | `/properties/:propertyId/checkpoints` | A G | |
| POST | `/properties/:propertyId/checkpoints` | A | |
| GET / PATCH | `/checkpoints/:id` | A (G read) | |

### Visitors (people)
| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/visitors` | A G | Search by name, phone or plate. G sees visitors with visits at assigned properties. |
| POST | `/visitors` | A G | Create a person record. (Residents add guests inline in `POST /visits` instead.) |
| GET / PATCH | `/visitors/:id` | A G | |
| GET | `/visitors/:id/visits` | A G | Visit history (scoped) |

### Visits
| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/visits` | A G R | Filters: `status`, `propertyId`, `from`, `to`, `hostUserId`, `search`. R: only hosted visits. |
| GET | `/visits/active` | A G | Currently `CHECKED_IN`, scoped, for the guard's "who is inside" list |
| POST | `/visits` | A G R | Pre-register (R: own unit, forced) or walk-in (G: `{ checkInNow: true, checkpointId }`) |
| GET | `/visits/:id` | A G R | |
| PATCH | `/visits/:id` | A G R | Only while `EXPECTED` |
| POST | `/visits/:id/cancel` | A G R | `EXPECTED → CANCELLED`, and revokes the active pass |
| POST | `/visits/:id/check-in` | A G | `{ checkpointId, passId?, openGate?: true }`. Runs in a transaction. Returns the visit plus the gate outcome. |
| POST | `/visits/:id/check-out` | A G | `{ checkpointId }` |
| POST | `/visits/:id/deny` | A G | `EXPECTED → DENIED`, with a reason (e.g. the guard refused entry) |

### Visitor passes
| Method | Path | Roles | Purpose |
|---|---|---|---|
| POST | `/visits/:id/passes` | A G R | Issue, or reissue (revokes the previous pass). `{ validFrom?, validUntil? }` defaults around the expected arrival. |
| GET | `/passes/:id` | A G R | Pass details and status (`ACTIVE`/`EXPIRED`/`REVOKED`/`USED`) |
| GET | `/passes/:id/qr` | A G R | `image/svg+xml` QR of the signed payload, for the resident to show at the gate |
| POST | `/passes/:id/revoke` | A G R | `{ reason }` |
| POST | `/passes/verify` | A G | `{ payload, checkpointId }` → `{ verdict: ALLOW_CHECK_IN\|ALLOW_CHECK_OUT\|DENY, reason?, visit?, visitor?, warnings[] }`. Always records an access event. |

### Gates (simulated)
| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/checkpoints/:id/gate` | A G | `{ state, changedAt, version }`. Polled by the UIs. |
| POST | `/checkpoints/:id/gate/commands` | A G | `{ command: OPEN\|CLOSE\|RESET\|SIMULATE_FAULT }` → 202 with the new state, or 409 `GATE_*`. `SIMULATE_FAULT` is disabled when `NODE_ENV=production`. |
| GET | `/checkpoints/:id/gate/events` | A G | Paginated gate history |
| GET | `/gates` | A G | All gates in scope with their current state (the gate monitor page) |

### Access events
| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/access-events` | A G | Filter by `result`, `denyReason`, `propertyId`, `checkpointId` and date |

### Visitor restrictions
| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/visitor-restrictions` | A G | G: read-only, scoped |
| POST | `/visitor-restrictions` | A | |
| PATCH | `/visitor-restrictions/:id` | A | Edit, or lift (`isActive: false`) |

### Incidents
| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/incidents` | A G | G: own reports only. Filter by `status`, `severity`, `category`, `propertyId`. |
| POST | `/incidents` | A G | G: the property must be one they're assigned to |
| GET | `/incidents/:id` | A G | |
| PATCH | `/incidents/:id` | A | Status, resolution notes. Valid status transitions are enforced. |

### Dashboard
| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/dashboard/summary?propertyId=` | A G | Visitors today, active now, completed today, denied today, open incidents |
| GET | `/dashboard/visitor-trends?days=14&propertyId=` | A | Daily check-ins and denials (SQL `date_trunc` in the property's time zone) |
| GET | `/dashboard/recent-activity?limit=10` | A | Recent incidents and gate events |

### Audit logs
| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/audit-logs` | A | Filter by `actorId`, `action`, `entityType`, `entityId` and date |

### Documentation
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/openapi.json` | Machine-readable OpenAPI 3.1 document, generated from the Zod schemas |
| GET | `/api/docs` | Swagger UI. Enabled in development. In production it is behind admin auth or disabled (decided in Phase 6). |

## 3. Example flow: guard scans a pre-registered visitor

```text
POST /api/v1/passes/verify   { "payload": "SGP1.4f6c…​.Qm9i…", "checkpointId": "…" }
→ 200 { "data": { "verdict": "ALLOW_CHECK_IN", "visit": {…}, "visitor": {…}, "warnings": [] } }

POST /api/v1/visits/{visitId}/check-in   { "checkpointId": "…", "passId": "4f6c…", "openGate": true }
→ 200 { "data": { "visit": { "status": "CHECKED_IN", … }, "gate": { "state": "OPENING", "action": "OPEN_REQUESTED" } } }

Same request again (double-tap, or a second guard):
→ 409 { "error": { "code": "VISIT_ALREADY_CHECKED_IN", … } }
```

## 4. Decisions to revisit later (not blocking)

- **Idempotency keys** (an `Idempotency-Key` header) for mobile retries on flaky networks.
  The conditional updates already make check-in and check-out safe to retry: a retry gets a
  409, and the client treats that as "already done". Proper idempotency keys are a possible
  Phase 6 improvement.
- **Server-Sent Events** for gate state instead of polling.

## 5. Phase 2 implementation notes

| Topic | Decision |
|---|---|
| Access-token claims | Added **`sid`** (session id = the refresh-token family). `POST /auth/logout` revokes exactly that session, even when the client no longer has its refresh token. |
| Refresh cookie | Name `sg_refresh`. `HttpOnly; SameSite=Strict; Path=/api/v1/auth`, plus `Secure` when `COOKIE_SECURE=true` (required in production). Responses carrying tokens send `Cache-Control: no-store`. |
| Origin check | A refresh **from the cookie** is refused with **403 `ORIGIN_NOT_ALLOWED`** when an `Origin` header is present and not in `CORS_ORIGINS`. A missing Origin (non-browser clients such as curl) is allowed. SameSite=Strict is the main defence. |
| Refresh lifetime | Sliding: every rotation issues a fresh 7-day token. A revoked-by-logout token gives 401 `UNAUTHENTICATED`. A rotated token gives 401 `REFRESH_TOKEN_REUSED` and revokes the family. Two parallel refreshes with the same token: one wins, the other counts as reuse. |
| Change password | Wrong current password → **422 `WRONG_PASSWORD`** (not 401, which would trigger the client's refresh logic). Success → 204; other sessions are revoked, the current one is kept. |
| Admin self-protection | An admin cannot change their own role or deactivate themselves → 422 `SELF_MODIFICATION_NOT_ALLOWED`. |
| User role changes | Leaving the GUARD role deletes the guard's property assignments. A non-resident's `unitId` is cleared automatically. Deactivation revokes all sessions. |
| Units for residents | `GET /properties/:propertyId/units` returns **only the resident's own unit** (data minimisation). |
| Generic conflicts | Duplicate property code, unit label (per property) or checkpoint name (per property) → 409 `CONFLICT`. Duplicate email → 409 `EMAIL_TAKEN`. |
| Extra codes | `PAYLOAD_TOO_LARGE` (413, body > 100 kB), `BUSINESS_RULE_VIOLATION` (422, e.g. unknown unit id in a body). |
| Validation details | Body fields are reported bare (`email`). Query and params are prefixed (`query.pageSize`, `params.id`). |

## 6. Phase 3 implementation notes

| Topic | Decision |
|---|---|
| Visitors and visits moved earlier | The Phase 3 web pages needed them, so `GET/POST/PATCH /visitors`, `GET /visitors/:id/visits`, `GET /visits`, `GET /visits/active`, `POST /visits`, `GET/PATCH /visits/:id` and `POST /visits/:id/cancel` were built in Phase 3. Check-in, check-out, deny and passes stay in Phase 5. |
| `POST /visits` body | Either `visitorId` (an existing person; admin/guard) or `visitor` (new person details), never both. Admin/guard must give `unitId` (a unit outside a guard's scope → 404) and may give `hostUserId` (must be an active resident of that unit, else 422). **Residents**: unit and host are forced to their own; `visitorId` is refused (422). All new visits are `PRE_REGISTERED`; walk-in "check in now" arrives with check-in in Phase 4/5. |
| Arrival window | `expectedArrivalAt` must be between 1 hour ago and 90 days ahead (422 `BUSINESS_RULE_VIOLATION`). `expectedDepartureAt` must be after arrival (400). |
| Edit and cancel | Conditional update `WHERE status = 'EXPECTED'`. Otherwise → **409 `INVALID_STATUS_TRANSITION`** (a new error code, reusable for incident status later). Cancelling also revokes any active pass in the same transaction. Two simultaneous cancels → exactly one 200 (tested). |
| Visitor scope | A guard sees a visitor only if that person has a visit at one of the guard's properties. Search covers name, phone and the plate of any of their visits. |
| `sg_session` cookie | Web login and refresh also set `sg_session=1; Path=/; HttpOnly; SameSite=Strict` (plus `Secure` in production), cleared on logout and on a failed cookie refresh. It holds no secret; the Next.js `proxy.ts` uses it only to redirect logged-out visitors before rendering. |
