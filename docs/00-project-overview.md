# 00 — Project Overview & Requirements

> **Status:** Phase 1 draft for approval. This file is the source of truth for *what* SecureGate
> does. [01-architecture.md](01-architecture.md) covers *how*.

## 1. Purpose

SecureGate replaces the paper visitor logbook at a security desk. It records who came in, who
they visited, when they left, who let them in, and what went wrong. It also lets residents and
employees tell security in advance who to expect.

The project has two goals:

1. **A portfolio piece** that reflects the real work of a security services company:
   guard workflows, access decisions, audit trails and incident reporting.
2. **A learning vehicle** for React Native/Expo, Node/Express, PostgreSQL, Docker, Nginx,
   PM2, Linux, SSH and CI/CD. The developer performs the infrastructure tasks personally,
   following the guides in `docs/`.

## 2. Users and roles

| Role | Primary client | Description |
|---|---|---|
| `ADMIN` | Web | Security operations manager. Has full access across all properties. |
| `GUARD` | Mobile | Works at one or more **assigned** properties. Handles visitors at checkpoints. |
| `RESIDENT` | Web | Resident or employee who belongs to one **unit** in one property. Hosts visitors. |

"Resident" covers both residents of a building and employees of an office tenant. The data
model treats a flat and an office suite the same way: both are a `Unit`.

### 2.1 Permission matrix (enforced by the API)

✅ = allowed. **Scoped** = allowed only for the caller's assigned properties (guard) or own
records (resident). ❌ = denied.

| Capability | ADMIN | GUARD | RESIDENT |
|---|---|---|---|
| Log in / refresh / log out / view own profile | ✅ | ✅ | ✅ |
| Manage users (create, edit, deactivate, assign guards to properties) | ✅ | ❌ | ❌ |
| Manage properties, units, checkpoints | ✅ | ❌ (read scoped) | ❌ (read own property) |
| Register a walk-in visitor | ✅ | Scoped | ❌ |
| Pre-register an expected visitor | ✅ | Scoped | Own unit only |
| Issue / revoke a visitor pass | ✅ | Scoped | Own visits only |
| Verify a QR pass / check in / check out | ✅ | Scoped | ❌ |
| Search visitors and visits | ✅ | Scoped | Own visits only |
| View active visitors | ✅ | Scoped | ❌ |
| Operate a gate (open, close, reset) | ✅ | Scoped | ❌ |
| Simulate a gate fault | ✅ | Scoped (only in non-production) | ❌ |
| Create an incident report | ✅ | Scoped | ❌ |
| Review incidents / change their status | ✅ | Own reports (read) | ❌ |
| Manage visitor restrictions (blocklist/watchlist) | ✅ | Read scoped | ❌ |
| Dashboard analytics | ✅ | Scoped summary | ❌ |
| Audit logs | ✅ | ❌ | ❌ |

**Out-of-scope access returns 404, not 403.** If a guard asks for a visit at a property they
are not assigned to, the API answers as if the visit does not exist. That way it does not
confirm that the record exists. A request blocked purely by role (for example a resident
calling `GET /users`) returns 403.

## 3. Functional requirements

### FR-1 Authentication & sessions
- FR-1.1 Users log in with email and password. Accounts can be deactivated. A deactivated
  user is rejected on their next request, not just at their next login.
- FR-1.2 Short-lived access tokens (15 min) and long-lived refresh tokens (7 days).
- FR-1.3 Refresh tokens rotate on every use. Reusing an old refresh token revokes the
  whole session family (theft detection).
- FR-1.4 Logout revokes the current session. "Log out everywhere" revokes all sessions.
- FR-1.5 The web client keeps the refresh token in an HttpOnly cookie. The mobile client
  keeps it in SecureStore.
- FR-1.6 Login is rate-limited per IP address and per email.

### FR-2 Administration
- FR-2.1 CRUD for users, with role assignment and guard-to-property assignments.
- FR-2.2 CRUD for properties (type: residential, office or commercial; time zone), units
  and checkpoints.
- FR-2.3 Each checkpoint optionally has a simulated barrier gate.

### FR-3 Visitor management
- FR-3.1 A **visitor** is a person: name, phone, optional email, optional company, and
  optional last 4 characters of an ID document. Visitors are reused across visits.
- FR-3.2 A **visit** is one occasion: the visitor, property, unit/host being visited,
  purpose, expected arrival (and optional departure), vehicle plate, and status.
- FR-3.3 Visit statuses: `EXPECTED → CHECKED_IN → CHECKED_OUT`, or `EXPECTED → CANCELLED`,
  or `EXPECTED → DENIED`. A no-show is not stored as a status. It is derived when an
  `EXPECTED` visit's pass has expired.
- FR-3.4 Guards register walk-in visitors and may check them in immediately.
- FR-3.5 Residents pre-register visitors for their own unit.
- FR-3.6 Check-in records the timestamp, guard and checkpoint. Check-out does the same.
- FR-3.7 Duplicate check-ins are impossible. This holds even when two guards scan the same
  pass at the same moment, and it is guaranteed by the database, not only by UI logic.
- FR-3.8 Search by visitor name/phone/plate. Filter by status, property, date range and
  host. All list endpoints are paginated.
- FR-3.9 Visitor history: a visitor's past visits (admin/guard) and a resident's hosted
  visits.

### FR-4 Visitor passes & QR codes
- FR-4.1 A pass belongs to one visit. It has a validity window (`validFrom`, `validUntil`).
- FR-4.2 The QR code holds a signed, tamper-evident payload. It holds no personal data.
- FR-4.3 Verification returns one verdict: allowed to check in, allowed to check out, or
  denied with a specific reason: malformed, bad signature, unknown, revoked, expired,
  not yet valid, wrong property, visitor restricted, already checked in, or visit completed.
- FR-4.4 Passes can be revoked. Reissuing a pass revokes the previous one. A visit has at
  most one active pass.
- FR-4.5 Every verification attempt is recorded as an **access event**, including denials.

### FR-5 Gate simulation
- FR-5.1 States: `CLOSED`, `OPENING`, `OPEN`, `CLOSING`, `ERROR`.
- FR-5.2 Only valid transitions are allowed (see the state machine in 01-architecture §6).
- FR-5.3 A successful check-in can trigger an automatic gate opening. The gate
  auto-closes after a configurable hold time.
- FR-5.4 Guards can open, close and reset a gate manually. Faults can be injected for
  testing.
- FR-5.5 Error cases are handled with specific error codes: gate already open, gate busy
  (moving), gate in error state, checkpoint has no gate, and simulated hardware failure.
- FR-5.6 Every gate command and state change is written to the gate event log and the
  audit log.

### FR-6 Visitor restrictions
- FR-6.1 Admins create restrictions against a visitor: `BLOCKED` (deny entry) or
  `WATCHLIST` (allow, but warn the guard). A restriction is either global or tied to one
  property, and has an optional time window.
- FR-6.2 Restrictions are checked during pass verification and check-in.

### FR-7 Incidents
- FR-7.1 Guards create incident reports with a category, severity, title, description,
  property, optional checkpoint, optional related visit, and the time it occurred.
- FR-7.2 Admins review incidents and move them through `OPEN → INVESTIGATING → RESOLVED → CLOSED`,
  with resolution notes.

### FR-8 Dashboard analytics (live database queries, nothing hard-coded)
- Total visitors today (in each property's time zone), currently active visitors, completed
  visits today, denied access attempts today, a 14-day visitor trend, recent incidents and
  recent gate operations.

### FR-9 Audit
- FR-9.1 Every important operation writes an append-only audit record: who, what, which
  entity, when, request ID, IP address, and redacted metadata. This covers logins, failed
  logins, user changes, check-ins and check-outs, pass issue and revoke, gate commands,
  restriction changes, and incident status changes.
- FR-9.2 Admins can browse and filter audit logs.

## 4. Non-functional requirements

| ID | Requirement |
|---|---|
| NFR-1 Security | Follows OWASP API Top 10 basics: server-side authorisation on every route, input validation, rate limiting, secure headers, restricted CORS, no secrets in logs or Git. See [13-security-checklist](13-security-checklist.md) (Phase 6). |
| NFR-2 Consistency | State changes that could race use transactions with conditional updates, backed by DB constraints (unique and partial unique indexes). |
| NFR-3 Observability | Structured JSON logs (pino) with a request ID on every line. Health endpoints for liveness and readiness. |
| NFR-4 Operability | Runs with one `docker compose up -d`. Restarts automatically after a crash. Has a documented rollback and backup/restore procedure. |
| NFR-5 Simplicity | A modular monolith with a single API instance. No message brokers, caches or microservices. |
| NFR-6 Accessibility | Keyboard-navigable web UI, semantic HTML, visible focus, and sufficient contrast. Mobile has touch targets of at least 44 pt and screen-reader labels on controls. |
| NFR-7 UX states | Every data view has loading, empty, error and success states. |
| NFR-8 Privacy | Data minimisation: no full ID numbers and no visitor photos. Fictional data only in development and tests. |
| NFR-9 Performance | Sized for a single small VPS (1–2 vCPU, 2–4 GB RAM). Typical list endpoints respond in under 200 ms with seed data. |

## 5. Explicitly out of scope

- Real barrier, turnstile, door controller or ID scanner hardware.
- Push notifications, SMS and email delivery. These would need paid services. They may
  be simulated later.
- Visitor photo capture, ID document storage, and facial recognition.
- Multi-tenant SaaS billing, SSO and OAuth providers.
- Offline-first mobile sync. The guard app requires connectivity. This trade-off is
  discussed in the architecture doc.
- Horizontal scaling (multiple API instances). Rate limits and gate timers are in-process
  by design.

## 6. Glossary

| Term | Meaning |
|---|---|
| Property | A building or site: a residential tower, an office block or a mall. |
| Unit | A flat, suite or tenant inside a property. Residents belong to one unit. |
| Checkpoint | A place where people are checked: a main gate, pedestrian gate, vehicle barrier or lobby desk. |
| Gate | The simulated barrier attached to a checkpoint (optional). |
| Visitor | A person who visits. Stored once and reused. |
| Visit | One occasion of a visitor coming to a property. |
| Pass | A time-limited, revocable credential for one visit, rendered as a QR code. |
| Access event | The result of one pass verification or check-in attempt (granted or denied). |
| Gate event | One gate command or state transition. |
| Audit log | An append-only record of who did what, for accountability. |
