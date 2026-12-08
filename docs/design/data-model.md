# Data Model: Entities, Relationships and Constraints

> **Status:** Implemented in Phase 2 as
> [apps/api/prisma/schema.prisma](../../apps/api/prisma/schema.prisma), which is now the source
> of truth. This document stays as the explanation of *why*. The Phase 2 implementation notes
> at the end list where the implementation differs from the original design.

Conventions:
- Primary keys are `UUID`s (`gen_random_uuid()`, built into Postgres 13+). The exception is
  `audit_logs`, which uses a `BIGINT` identity (high volume, naturally ordered). UUIDs avoid
  leaking record counts and are safe to expose in URLs and QR codes.
- Every timestamp is `timestamptz`, stored in UTC.
- Prisma models are PascalCase and mapped to snake_case tables and columns (`@@map`, `@map`).
- History tables (`visits`, `access_events`, `gate_events`, `audit_logs`, `incidents`) use
  `ON DELETE RESTRICT`. Accountability records are never cascaded away. Users and properties
  are **deactivated** (`is_active = false`), never deleted.

## Entity-relationship diagram

```mermaid
erDiagram
  User ||--o{ RefreshToken : "has sessions"
  User }o--o| Unit : "resident of"
  User ||--o{ GuardAssignment : "guard at"
  Property ||--o{ GuardAssignment : ""
  Property ||--o{ Unit : contains
  Property ||--o{ Checkpoint : has
  Visitor ||--o{ Visit : makes
  Property ||--o{ Visit : "visited at"
  Unit ||--o{ Visit : "destination"
  User |o--o{ Visit : "hosts"
  Visit ||--o{ VisitorPass : "has (≤1 active)"
  Visitor ||--o{ VisitorRestriction : "restricted by"
  Property |o--o{ VisitorRestriction : "scoped to (null = all)"
  Checkpoint ||--o{ GateEvent : logs
  Checkpoint ||--o{ AccessEvent : "attempts at"
  VisitorPass |o--o{ AccessEvent : "scanned as"
  Property ||--o{ Incident : "occurred at"
  Checkpoint |o--o{ Incident : ""
  User ||--o{ Incident : reports
  User |o--o{ AuditLog : "actor of"
```

## Enums

| Enum | Values |
|---|---|
| `Role` | `ADMIN`, `GUARD`, `RESIDENT` |
| `PropertyType` | `RESIDENTIAL`, `OFFICE`, `COMMERCIAL` |
| `CheckpointType` | `MAIN_GATE`, `VEHICLE_BARRIER`, `PEDESTRIAN_GATE`, `LOBBY_DESK` |
| `GateState` | `CLOSED`, `OPENING`, `OPEN`, `CLOSING`, `ERROR` |
| `GateCommand` | `OPEN`, `CLOSE`, `RESET`, `SIMULATE_FAULT` (plus system triggers `AUTO_OPEN`, `AUTO_CLOSE`, `MOVEMENT_COMPLETE`, `INTERRUPTED`) |
| `VisitStatus` | `EXPECTED`, `CHECKED_IN`, `CHECKED_OUT`, `CANCELLED`, `DENIED` |
| `VisitSource` | `PRE_REGISTERED`, `WALK_IN` |
| `AccessResult` | `GRANTED`, `DENIED` |
| `AccessDenyReason` | `PASS_MALFORMED`, `PASS_SIGNATURE_INVALID`, `PASS_NOT_FOUND`, `PASS_REVOKED`, `PASS_EXPIRED`, `PASS_NOT_YET_VALID`, `WRONG_PROPERTY`, `VISITOR_BLOCKED`, `ALREADY_CHECKED_IN`, `VISIT_COMPLETED`, `VISIT_CANCELLED` |
| `RestrictionType` | `BLOCKED`, `WATCHLIST` |
| `IncidentCategory` | `UNAUTHORIZED_ACCESS`, `TAILGATING`, `SUSPICIOUS_ACTIVITY`, `PROPERTY_DAMAGE`, `THEFT`, `MEDICAL`, `FIRE_SAFETY`, `EQUIPMENT_FAULT`, `OTHER` |
| `IncidentSeverity` | `LOW`, `MEDIUM`, `HIGH`, `CRITICAL` |
| `IncidentStatus` | `OPEN`, `INVESTIGATING`, `RESOLVED`, `CLOSED` |

## Entities

### User (`users`)
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| email | text, **unique** | Stored lower-cased (normalised in the service) |
| password_hash | text | Argon2id encoded string. Never selected by default in API responses. |
| full_name | text | |
| phone | text? | |
| role | Role | |
| is_active | bool, default true | Checked on every authenticated request |
| unit_id | uuid? FK → units | Required when `role = RESIDENT` (enforced in the service + CHECK constraint) |
| last_login_at | timestamptz? | |
| created_at / updated_at | timestamptz | |

### RefreshToken (`refresh_tokens`)
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| user_id | uuid FK → users (cascade) | Sessions die with the user |
| token_hash | text, **unique** | SHA-256 of the opaque token. The raw token is never stored. |
| family_id | uuid, indexed | One per login. Reuse → revoke the whole family. |
| expires_at | timestamptz | |
| revoked_at | timestamptz? | |
| replaced_by_id | uuid? | The rotation chain |
| client | text | `web` or `mobile` |
| user_agent | text? | Truncated. Lets a user recognise their sessions. |
| created_at | timestamptz | |

### Property (`properties`)
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| name | text | |
| code | text, **unique** | Short code, e.g. `HBT` |
| type | PropertyType | |
| address | text | Fictional in seeds |
| timezone | text | IANA name, e.g. `Asia/Kuala_Lumpur`. Defines "today" for analytics. |
| is_active | bool | |

### Unit (`units`)
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| property_id | uuid FK | |
| label | text | e.g. `Tower A-12-03`, `Level 7 – Northwind Ltd` |
| | | **unique (property_id, label)** |

### GuardAssignment (`guard_assignments`)
| Column | Type | Notes |
|---|---|---|
| guard_id | uuid FK → users | |
| property_id | uuid FK → properties | |
| | | **PK (guard_id, property_id)**: the many-to-many join table |

### Checkpoint (`checkpoints`)
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| property_id | uuid FK | |
| name | text | **unique (property_id, name)** |
| type | CheckpointType | |
| has_gate | bool | `LOBBY_DESK` usually has no barrier |
| gate_state | GateState, default `CLOSED` | Only meaningful when `has_gate` |
| gate_state_changed_at | timestamptz | |
| gate_version | int, default 0 | Optimistic locking for gate transitions |
| is_active | bool | |

*Why is gate state on the checkpoint instead of in a `Gate` table?* Each checkpoint has at
most one barrier, so a 1:1 table adds a join and buys nothing. If a checkpoint ever needed
several gates, splitting the table is a straightforward migration.

### Visitor (`visitors`)
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| full_name | text | Indexed for search (`lower(full_name)`, trigram index optional later) |
| phone | text | Indexed |
| email | text? | |
| company | text? | |
| id_last4 | text? | Data minimisation: never the full ID number |
| created_by_id | uuid FK → users | |
| created_at / updated_at | timestamptz | |

Phone is **not** unique. Two visitors can share a reception phone number, and fictional seed
data may collide. Deduplication is a UI suggestion ("existing visitor with this phone?"), not a
constraint.

### Visit (`visits`)
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| visitor_id | uuid FK | |
| property_id | uuid FK | Denormalised from unit for scope filtering and indexes |
| unit_id | uuid FK | Where they're going |
| host_user_id | uuid? FK → users | The resident who pre-registered, or the host picked by the guard |
| source | VisitSource | |
| purpose | text | |
| vehicle_plate | text? | Indexed, upper-cased |
| expected_arrival_at | timestamptz | |
| expected_departure_at | timestamptz? | |
| status | VisitStatus | |
| checked_in_at / checked_out_at | timestamptz? | |
| check_in_checkpoint_id / check_out_checkpoint_id | uuid? FK | |
| checked_in_by_id / checked_out_by_id | uuid? FK → users | |
| created_by_id | uuid FK → users | |
| notes | text? | |
| created_at / updated_at | timestamptz | |

Constraints and indexes:
- `CHECK (checked_out_at IS NULL OR checked_out_at >= checked_in_at)`
- `CHECK (status <> 'CHECKED_IN' OR checked_in_at IS NOT NULL)`
- **Partial unique:** `UNIQUE (visitor_id, property_id) WHERE status = 'CHECKED_IN'`
  (raw SQL in the migration). The same person can't be "inside" a property twice.
- Index `(property_id, status)` for "active visitors". Index `(property_id, expected_arrival_at)`
  for today's list. Index `(host_user_id, created_at DESC)` for resident history.

### VisitorPass (`visitor_passes`)
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | Embedded in the QR payload, with an HMAC |
| visit_id | uuid FK | |
| valid_from / valid_until | timestamptz | `CHECK (valid_until > valid_from)` |
| issued_by_id | uuid FK → users | |
| issued_at | timestamptz | |
| revoked_at | timestamptz? | |
| revoked_by_id | uuid? | |
| revoke_reason | text? | |
| last_scanned_at | timestamptz? | |

- **Partial unique:** `UNIQUE (visit_id) WHERE revoked_at IS NULL`, so a visit has at most one
  active pass.
- "Expired" is **computed** (`now() > valid_until`), not stored. No cron job is needed, and
  the value can never be stale.

### VisitorRestriction (`visitor_restrictions`)
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| visitor_id | uuid FK | |
| property_id | uuid? FK | `NULL` = applies to all properties |
| type | RestrictionType | `BLOCKED` denies; `WATCHLIST` warns |
| reason | text | |
| starts_at | timestamptz | |
| ends_at | timestamptz? | `NULL` = indefinite |
| is_active | bool | Lifted restrictions are kept for history |
| created_by_id | uuid FK → users | |

### AccessEvent (`access_events`)
One row per verification or check-in attempt. This table powers "denied access attempts".

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| checkpoint_id | uuid FK | |
| property_id | uuid FK | Denormalised for analytics |
| actor_id | uuid FK → users | The guard who scanned |
| pass_id | uuid? FK | `NULL` for malformed or forged payloads |
| visit_id | uuid? FK | |
| result | AccessResult | |
| deny_reason | AccessDenyReason? | |
| created_at | timestamptz | Index `(property_id, created_at)` |

### GateEvent (`gate_events`)
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| checkpoint_id | uuid FK | Index `(checkpoint_id, created_at DESC)` |
| command | GateCommand | What was requested or what happened |
| from_state / to_state | GateState | `to_state = from_state` for rejected commands |
| success | bool | |
| error_code | text? | e.g. `GATE_ALREADY_OPEN`, `SIMULATED_FAULT`, `INTERRUPTED` |
| actor_id | uuid? FK | `NULL` for timer-driven transitions |
| visit_id | uuid? FK | When opened by a check-in |
| created_at | timestamptz | |

### Incident (`incidents`)
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| property_id | uuid FK | |
| checkpoint_id | uuid? FK | |
| related_visit_id | uuid? FK | |
| reported_by_id | uuid FK → users | |
| category | IncidentCategory | |
| severity | IncidentSeverity | |
| status | IncidentStatus, default `OPEN` | |
| title | text | |
| description | text | |
| occurred_at | timestamptz | |
| resolution_notes | text? | |
| resolved_at | timestamptz? | |
| updated_by_id | uuid? | |
| created_at / updated_at | timestamptz | Index `(property_id, status, created_at DESC)` |

### AuditLog (`audit_logs`)
Append-only. The application never issues an `UPDATE` or `DELETE` against it.

| Column | Type | Notes |
|---|---|---|
| id | bigint identity PK | |
| actor_id | uuid? FK | `NULL` for system actions and failed logins with unknown emails |
| action | text | Dotted verb, e.g. `auth.login_failed`, `visit.check_in`, `gate.command`, `user.deactivate` |
| entity_type / entity_id | text / text? | |
| property_id | uuid? | For scoped filtering |
| metadata | jsonb | Redacted. Never passwords, tokens or QR payloads. |
| ip | text? | From `req.ip` (trust proxy configured) |
| request_id | text? | Correlates with application logs |
| created_at | timestamptz | Index `(created_at DESC)`, `(entity_type, entity_id)` |

**Why three event tables?** `audit_logs` answers *"who did what?"* for accountability. It is
generic, written by every module, and has a free-form `metadata` field. `access_events` and
`gate_events` are **domain data** with typed columns and indexes that analytics and the gate
monitor query directly. Squeezing them into JSON metadata would make dashboard queries slow
and fragile.

## Seed data (Phase 2)

All seed data is fictional. It includes 2 properties (one residential tower, one office block)
with units and checkpoints, 1 admin, 3 guards (one assigned to both properties), 4 residents,
around 30 visitors, and visits spread over the last 14 days so the trend chart has data. It
also includes a few denied access events, incidents and gate events. The seed is idempotent
(upserts keyed by email/code), so re-running it is safe.

## Phase 2 implementation notes

What changed or was decided while writing the real schema:

| Topic | Decision |
|---|---|
| Partial unique indexes | Expressed **in the schema** with Prisma 7's `partialIndexes` preview feature (`@@unique([...], where: raw("..."))`), not as raw SQL. Prisma then knows about them, and later migrations won't try to drop them. |
| CHECK constraints | Raw SQL in migration `..._check_constraints` (7 constraints): resident has a unit; check-out after check-in; `CHECKED_IN` has a time; pass and restriction windows; a denied access event has a reason (and a granted one has none); `gate_version >= 0`. Prisma ignores CHECK constraints when diffing, verified with `prisma migrate diff`. |
| `audit_logs.id` | `BIGSERIAL` (Prisma `BigInt @default(autoincrement())`) rather than an identity column. Same behaviour for us. Note: JavaScript receives it as a `BigInt`, so the audit-log endpoint must send it as a string. |
| Timestamps | `properties`, `units`, `checkpoints`, `visitor_restrictions` and `guard_assignments` also got `created_at` (and `updated_at` where rows change). |
| PostgreSQL enum type names | snake_case (`visit_status`, `gate_state`, …) via `@@map`. |
| Visitor name index | The `lower(full_name)` expression index is **not** created yet. Prisma cannot describe expression indexes, and a raw-SQL one risks being dropped by later migrations. Search uses `ILIKE`, which a B-tree would not help anyway. Revisit with a trigram index if search becomes slow. |
| Password hashes | The Prisma client is configured with a global `omit` for `User.passwordHash`, so the hash is never loaded unless a query opts in. |
