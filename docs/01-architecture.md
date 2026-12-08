# 01 — Architecture

> **Status:** Phase 1 proposal for approval. Sections marked *(verify in Phase N)* depend on
> a framework detail that is confirmed against official documentation when that phase
> starts.

---

## Start here: the architecture in plain English

> Read this part first. Everything after it is the detailed engineering reference. You can
> come back to that later, one section at a time, when we build each piece.

### The story

Think of the security desk at the entrance of an office tower. Today a guard writes visitor
names in a paper book. SecureGate replaces that book.

1. **Sarah** (a resident) opens the website and types: *"My friend Ali is coming at 3pm."*
   The system creates a **QR code** for Ali, and Sarah sends it to him.
2. Ali arrives. **The guard** opens the SecureGate app on their phone and scans Ali's QR code.
3. The app asks the server: *"Is this QR code valid?"* The server checks it: real code? not
   expired? not cancelled? Ali not banned? It answers **"Yes, let him in."**
4. The guard taps **Check in**. The server records the time and who let him in, and the
   (pretend) **gate opens**.
5. When Ali leaves, the guard taps **Check out**.
6. **The admin** (security manager) sees all of this on the website: who's inside right now,
   how many visitors came today, incidents, and a full history of who did what.

### The pieces, and what each one does

```text
   Sarah / Admin                     Guard
   (web browser)                     (phone app)
        │                                │
        └──────────────┬─────────────────┘
                       ▼
                ┌─────────────┐
                │    Nginx    │   the front door
                └─────────────┘
                  │          │
       web pages  │          │  "/api/..." requests
                  ▼          ▼
        ┌────────────┐   ┌────────────────┐
        │  Website   │   │      API       │   the brain
        │ (Next.js)  │   │ (Node/Express) │
        └────────────┘   └────────────────┘
                                 │
                                 ▼
                         ┌──────────────┐
                         │   Database   │   the memory
                         │ (PostgreSQL) │
                         └──────────────┘
```

| Piece | Plain description | Folder |
|---|---|---|
| **Website** | The screens for admins and residents. It only *shows* things and *asks* the API. It makes no decisions. | `apps/web` |
| **Phone app** | The guard's tool: QR scanner, visitor list, gate buttons. A real phone app built with React Native + Expo, not a website in a wrapper. | `apps/mobile` |
| **API** | **The brain.** The only part that decides anything: *Is this person logged in? Are they allowed to do this? Is this QR valid? Open the gate.* | `apps/api` |
| **Database** | **The memory.** Stores users, visitors, visits, QR passes, gate history, incidents and the audit log. Only the API talks to it. | runs in Docker |
| **Nginx** | **The front door.** Every request arrives here first. Page requests go to the website, and `/api/...` requests go to the API. It also handles HTTPS (the padlock). | `infrastructure/nginx` |
| **Shared code** | Rules written once and used by all three apps, e.g. *"a visitor needs a name and a phone number."* | `packages/shared` |

### The one rule to remember: the API is the only judge

The website and the phone app are **just screens**. If a resident hacks their browser to show
an "Admin" button and clicks it, the API still answers **"No."** Every permission is checked
on the server, never only in the screens.

**Compared with Supabase:** in Supabase projects, the frontend often talks to the database
directly, protected by row-level security. Here there is a separate backend (the API) between
the screens and the database, and it owns all the rules. This is the main thing you'll learn
by building it.

### Logging in, simply

When you log in, the API gives you **two keys**:

| Key | Lasts | Used for |
|---|---|---|
| **Short key** (access token) | 15 minutes | Sent with every request: *"It's me, Sarah."* |
| **Long key** (refresh token) | 7 days | Used only to get a new short key when the old one runs out |

- The **website** keeps the long key in a special cookie that JavaScript can't read, so a
  malicious script can't steal it.
- The **phone app** keeps it in the phone's encrypted storage.
- Each time the long key is used, it's swapped for a new one. If someone ever uses an **old**
  long key, the API assumes it was stolen and logs that person out everywhere.

### What "Expo" is, simply

- **React** builds websites. **React Native** builds real phone apps with the same React
  style: `<View>` instead of `<div>`, `<Pressable>` instead of `<button>`.
- **Expo** makes React Native easy to set up. **Expo is to React Native what Next.js is to
  React.** It gives you file-based routing (`app/scan.tsx` becomes the "scan" screen), a
  camera for QR scanning, and secure storage.
- **Expo Go** is an app on your phone. While you develop, your PC serves the app's code over
  Wi-Fi, Expo Go runs it, and every save updates the phone instantly. That's why the phone and
  the PC must be on the same Wi-Fi.

### Where it runs

| Stage | Where |
|---|---|
| **Developing (your PC)** | The API, website and Expo run with Node on Windows. The database runs in Docker. Your phone runs Expo Go. |
| **Production (a rented Linux server)** | Everything runs in **Docker containers** (each piece in its own sealed box), started together with one command: `docker compose up`. |
| **Automatic deploys** | GitHub Actions tests every push. When `main` changes, it ships the new version to the server. |
| **Side exercise** | Run the API with **PM2** (a process manager) instead of Docker, so you learn both ways. |

### The build order

1. Database + API + login *(Phase 2)*
2. Website *(Phase 3)*
3. Phone app *(Phase 4)*
4. QR codes, gate, incidents *(Phase 5)*
5. Tests and security *(Phase 6)*
6. Docker *(Phase 7)*
7. Real server + HTTPS *(Phase 8)*
8. PM2 + automatic deploys *(Phase 9)*
9. Breaking things on purpose to learn troubleshooting *(Phase 10)*

---

## Detailed reference

Contents
1. System context
2. How a request travels
3. Repository layout and deviations from the brief
4. API internals (layering)
5. Authentication & authorisation design
6. Gate simulation design
7. QR visitor pass design
8. Consistency: preventing duplicate or inconsistent records
9. Web application design
10. Mobile application design
11. Observability
12. Deployment topology (Docker Compose, and the separate PM2 exercise)
13. CI/CD overview
14. Key decisions and trade-offs
15. Compatibility concerns (verified 2026-12-02)

Related: [design/data-model.md](design/data-model.md), [design/api-design.md](design/api-design.md).

---

## 1. System context

```mermaid
flowchart LR
  subgraph Clients
    B[Browser<br/>Admin / Resident<br/>Next.js UI]
    M[Guard phone<br/>Expo app]
  end
  subgraph VPS["Ubuntu VPS (Docker Compose)"]
    N[Nginx<br/>:80 / :443<br/>TLS termination]
    W[web<br/>Next.js server<br/>:3000]
    A[api<br/>Express<br/>:4000]
    G((Gate simulator<br/>in-process))
    P[(PostgreSQL 18<br/>:5432<br/>volume: pgdata)]
  end
  B -- HTTPS --> N
  M -- HTTPS /api/v1 --> N
  N -- "/ (pages)" --> W
  N -- "/api/*" --> A
  A --- G
  A -- SQL via Prisma --> P
```

- **One public entry point.** Only Nginx publishes ports (80 and 443) on the VPS. `web`,
  `api` and `postgres` are reachable only on the internal Docker network.
- **The web app does not reach the database.** Every read and write goes through the API.
  Next.js is a UI server only. This gives one place where authorisation is enforced.
- **The browser talks to the API on the same origin** (`https://<domain>/api/v1`).
  Same-origin means `SameSite=Strict` cookies work, and the browser needs no CORS.
- **The mobile app calls the API directly.** CORS does not apply to native apps; it is a
  browser-only mechanism.

## 2. How a request travels

Take a guard scanning a QR code at the main gate:

1. **Phone (Expo app).** `expo-camera` decodes the QR text `SGP1.<passId>.<sig>`. The app
   sends `POST https://<domain>/api/v1/passes/verify` with `Authorization: Bearer <access JWT>`.
2. **DNS → VPS → Nginx.** The TLS handshake completes at Nginx, which holds the
   Let's Encrypt certificate. Nginx matches `location /api/` and proxies to
   `http://api:4000`. Docker's embedded DNS resolves `api` to the container's IP. Nginx adds
   `X-Forwarded-For`, `X-Forwarded-Proto` and `X-Request-Id`.
3. **Express middleware chain:** `request-id → pino-http logger → helmet → cors → json body limit
   → rate limiter → router`.
4. **Route middleware:** `authenticate` (verify the JWT signature and expiry, then load the
   user and check `isActive`) → `authorize('GUARD','ADMIN')` → `validate({ body: VerifyPassSchema })`.
5. **Controller** calls `passService.verify(actor, payload, checkpointId)`.
6. **Service:** checks the HMAC signature (no DB needed for forgeries), loads the pass, visit
   and visitor, checks that the guard is assigned to the property, checks the validity
   window, revocation and restrictions, and writes an `AccessEvent`. It returns a verdict.
7. **Response:** `200 { data: { verdict: "ALLOW_CHECK_IN", visit: {...}, warnings: [] } }`.
   Pino logs one line with the method, path, status, duration and request ID. Tokens are
   redacted.
8. The guard taps **Check in**: `POST /api/v1/visits/:id/check-in` runs a transaction (§8),
   then asks the gate simulator to open. The response includes the new gate state.

When something fails, the hop where it fails determines the symptom. Nginx returns **502** if
the API container is down, and **504** if the API is too slow. The API returns **401**,
**403** or **404** for auth and scope problems. A **500** with a request ID means an unexpected
error, and that request ID appears in `docker compose logs api`. These are the troubleshooting
paths covered in [12-troubleshooting.md](12-troubleshooting.md).

## 3. Repository layout and deviations from the brief

```text
securegate/
├── apps/
│   ├── api/
│   │   ├── prisma/                 schema.prisma, migrations/, seed.ts
│   │   ├── prisma.config.ts        Prisma 7 CLI config (datasource URL, seed command)
│   │   ├── src/
│   │   │   ├── app.ts              builds the Express app (imported by tests)
│   │   │   ├── server.ts           listen(), graceful shutdown
│   │   │   ├── config/env.ts       Zod-validated environment
│   │   │   ├── lib/                logger, prisma client, errors, pagination, crypto
│   │   │   ├── middleware/         authenticate, authorize, validate, rate-limit, error-handler
│   │   │   ├── modules/<feature>/  routes, controller, service, schemas, queries, *.test.ts
│   │   │   ├── openapi/            OpenAPI registry + Swagger UI mounting
│   │   │   └── generated/prisma/   Prisma client output (git-ignored)
│   │   └── test/                   integration tests (Supertest + real Postgres)
│   ├── web/                        created with create-next-app in Phase 3
│   └── mobile/                     created with create-expo-app in Phase 4
├── packages/shared/                Zod schemas, enums, error codes, types
├── infrastructure/
│   ├── docker/api.Dockerfile, web.Dockerfile
│   ├── nginx/                      securegate.conf (+ a local HTTP-only variant)
│   └── pm2/ecosystem.config.cjs
├── scripts/                        backup-db.sh, restore-db.sh, smoke-test.sh
├── .github/workflows/              ci.yml, deploy.yml
├── docker-compose.yml              production stack (nginx, web, api, postgres, migrate job)
├── docker-compose.dev.yml          local development: postgres only
├── pnpm-workspace.yaml, package.json, tsconfig.base.json, .node-version
└── .env.example, README.md, CLAUDE.md
```

**Deviations from the brief, and why:**

| Change | Reason |
|---|---|
| Added `docker-compose.dev.yml` | Phase 2 needs a PostgreSQL database before the full Docker phase (7). Running only Postgres in Docker is a gentle first contact with containers, and it avoids installing Postgres natively on Windows. |
| Dockerfiles live in `infrastructure/docker/` but **build from the repo root** | In a monorepo, the API image needs `pnpm-lock.yaml`, `pnpm-workspace.yaml` and `packages/shared`. The build context must be the root (`docker build -f infrastructure/docker/api.Dockerfile .`). |
| `prisma/` lives under `apps/api/` | The database belongs to the API. No other app touches it. |
| Added `docs/design/` and `docs/implementation-plan.md` | The data model and API catalogue are reference material, not step-by-step guides. Keeping them separate keeps guides 03 and 04 focused on learning. |
| PM2 ecosystem file is `.cjs` | The API package is ESM (`"type": "module"`), and PM2 loads its config with `require()`. |
| `apps/web` and `apps/mobile` are not pre-created | `create-next-app` and `create-expo-app` expect an empty target. Running them yourself is part of the learning (Phases 3 and 4). |

**Package manager: pnpm workspaces.** pnpm is fast and has a strict `node_modules` layout,
which catches undeclared dependencies. It supports `workspace:*` links and **catalogs**, which
keep React at exactly 19.3.0 for both web and mobile. Expo has supported pnpm's isolated layout
since SDK 54. The fallback, if Metro misbehaves, is `nodeLinker: hoisted`. There is no
Turborepo or Nx, because `pnpm -r` is enough for four packages.

**Shared package strategy.** `packages/shared` is compiled with `tsc` to `dist/` (ESM + `.d.ts`)
and depends only on `zod`. All three consumers (Node, Next.js and Metro) read plain JavaScript,
so no consumer needs special transpilation settings. During development, `pnpm dev` runs
`tsc --watch` for it.

## 4. API internals (layering)

```mermaid
flowchart TB
  R["*.routes.ts<br/>path + middleware chain"] --> C["*.controller.ts<br/>read validated req → call service → send response"]
  C --> S["*.service.ts<br/>business rules · scope checks · transactions · audit"]
  S --> Q["*.queries.ts (optional)<br/>complex / raw SQL"]
  S --> PR[(Prisma client)]
  Q --> PR
  MW["middleware/<br/>authenticate · authorize · validate · rateLimit"] -.-> R
  E["error-handler<br/>AppError → JSON"] -.-> C
```

- **Controllers** know HTTP (status codes and `res.json`). They do not contain business rules.
- **Services** know nothing about Express. They receive an `actor` (`{ id, role, propertyIds,
  unitId }`) and plain inputs. This makes them unit-testable and reusable. For example, the
  walk-in "register and check in now" flow reuses `visitService.checkIn()`.
- **No repository layer over Prisma.** Prisma is already a typed data-access layer.
  Wrapping it in `UserRepository.findById()` would add files without adding value at this
  size. Raw SQL for analytics goes in `*.queries.ts` using Prisma's tagged-template
  `$queryRaw`, which is parameterised.
- **Errors:** services throw `AppError(code, httpStatus, message, details?)`. Express 5
  forwards rejected promises from async handlers to the error handler automatically, so no
  `asyncHandler` wrapper is needed. The central handler maps `AppError`, `ZodError` and known
  Prisma errors (e.g. `P2002` unique violation → 409) to the standard error shape. Anything
  else becomes a generic 500, and the stack trace appears only in the logs.

## 5. Authentication & authorisation design

```mermaid
sequenceDiagram
  participant C as Client
  participant API
  participant DB
  C->>API: POST /auth/login {email, password, client}
  API->>DB: find user, argon2.verify(hash, password)
  API->>DB: insert RefreshToken {hash(token), familyId, expiresAt}
  API-->>C: 200 {accessToken (15m JWT)} + refresh (cookie for web | body for mobile)
  Note over C: ... 15 minutes later, a request returns 401 TOKEN_EXPIRED
  C->>API: POST /auth/refresh (cookie or body)
  API->>DB: find by hash; if revoked → REUSE → revoke whole family, 401
  API->>DB: revoke old, insert new (same familyId), in one transaction
  API-->>C: 200 {new accessToken} + new refresh token
```

| Element | Decision |
|---|---|
| Password hashing | **Argon2id** (`argon2` package, library defaults ≈ OWASP baseline). Login timing for unknown emails is equalised by verifying against a dummy hash. |
| Access token | JWT, HS256, signed with `jose`. 15 min. Claims: `sub`, `role`, `sid` (session = refresh-token family, used by logout), `iss`, `aud`, `iat`, `exp`, `jti`. Sent as `Authorization: Bearer`. |
| Refresh token | **Opaque** 256-bit random value, **not a JWT**. Only its SHA-256 hash is stored, so a database leak does not leak usable tokens. It has a `familyId` (one per login), and rotation creates a new token in the same family. |
| Reuse detection | If an already-rotated token is presented, assume theft: revoke every token in that family and return 401. The genuine user logs in again. |
| Web storage | Access token **in memory** (a JS variable). Refresh token in an `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth` cookie. JavaScript can never read the refresh token. Requests use a Bearer header, not cookies, so ordinary API calls are not exposed to CSRF. The refresh endpoint additionally checks the `Origin` header. |
| Mobile storage | Both tokens in **Expo SecureStore** (Android Keystore / iOS Keychain). The refresh token is sent in the JSON body. |
| Per-request user load | `authenticate` loads the user and their property assignments on every request (one indexed query). This makes deactivation and role changes **take effect immediately**, not after up to 15 minutes. The cost is acceptable at this scale. |
| Role checks | `authorize(...roles)` middleware on each route. |
| Scope checks | Services apply scope filters. A guard sees only data `where propertyId in actor.propertyIds`; a resident sees only `where hostUserId = actor.id`. Out of scope → 404. |
| Rate limiting | `express-rate-limit`: login 5/min per IP+email, refresh 30/min, global 300/min per IP. In-memory store (single instance; see trade-offs). `app.set('trust proxy', TRUST_PROXY_HOPS)` so the client IP comes from Nginx's `X-Forwarded-For`. |
| Headers | `helmet` defaults. CORS uses an explicit allowlist from `CORS_ORIGINS`, with credentials only for those origins. |

**Why not server-side sessions in a cookie for everything?** That would be simpler for the
web app alone. But the mobile client and the learning goal (JWT with rotation and revocation)
both favour tokens. The hybrid above keeps the stateless, fast access-token check, and keeps
revocation where it matters: at refresh time, plus the per-request `isActive` check.

## 6. Gate simulation design

### 6.1 State machine (pure function, unit-tested)

```mermaid
stateDiagram-v2
  [*] --> CLOSED
  CLOSED --> OPENING: OPEN cmd / visitor authorised
  OPENING --> OPEN: movement complete
  OPENING --> ERROR: fault
  OPEN --> CLOSING: CLOSE cmd / hold timer elapsed
  CLOSING --> CLOSED: movement complete
  CLOSING --> ERROR: fault
  CLOSED --> ERROR: SIMULATE_FAULT
  OPEN --> ERROR: SIMULATE_FAULT
  ERROR --> CLOSED: RESET (guard/admin)
```

`transition(state, event) → { next } | { error: GATE_ALREADY_OPEN | GATE_BUSY | GATE_IN_ERROR | INVALID_TRANSITION }`.
It is a pure function with no I/O, so every valid and invalid pair can be tested in a table-driven unit test.

### 6.2 Simulator (side effects)

- Gate state is persisted on the `Checkpoint` row (`gateState`, `gateStateChangedAt`,
  `gateVersion`). Every transition is an **optimistic-locked** update:
  `UPDATE ... SET state=$next, version=version+1 WHERE id=$id AND version=$seen`.
  If 0 rows are updated, someone else changed the gate first, and the API returns 409
  `GATE_BUSY`.
- Timed transitions (OPENING→OPEN, OPEN→CLOSING, CLOSING→CLOSED) are scheduled with
  in-process `setTimeout`. Durations come from the env vars `GATE_*_MS`.
- `GATE_FAULT_RATE` makes a movement fail randomly into `ERROR`. This is used in the
  failure-simulation exercises.
- **Restart recovery:** on API boot, any gate left in `OPENING` or `CLOSING` (its timer was
  lost when the process died) moves to `ERROR` with reason `INTERRUPTED`. A guard must
  reset it. This mirrors how real controllers fail safe, and it is an example of what happens
  when a container crashes.
- Each transition writes a `GateEvent`. Each *command* also writes an `AuditLog`.
- Clients see live state by **polling** `GET /checkpoints/:id/gate` every 2–3 s while the
  gate screen is open (TanStack Query `refetchInterval`).

**Check-in while the gate is already open:** the check-in succeeds, and the response reports
`gate: { state: "OPEN", action: "NONE_ALREADY_OPEN" }`. A manual `OPEN` command on an open
gate returns `409 GATE_ALREADY_OPEN`. Denying a valid visitor because the barrier happens to
be up would be wrong.

## 7. QR visitor pass design

QR payload: `SGP1.<passId>.<sig>`, where `sig = base64url(HMAC-SHA256(PASS_SIGNING_SECRET, "SGP1." + passId))[0..22]`.

| Property | How it is achieved |
|---|---|
| Tamper-evident | Changing the pass ID breaks the HMAC. Forgeries are rejected with a constant-time comparison **before any DB query**. |
| No personal data in the QR | It holds only a UUID and a signature. |
| Revocable, expirable | The real decision is made against the DB row (`revokedAt`, `validFrom`, `validUntil`, visit status). |
| Can be re-displayed | The payload is derived from `passId` plus the server secret, so the resident can view their pass again without the server storing a bearer secret. |
| Versioned | The `SGP1` prefix allows a future format change. |

Alternatives considered:
- **A signed JWT in the QR.** Too long for a dense QR code, and it exposes claims.
- **A random code stored hashed.** It cannot be re-displayed after creation.
- **A random code stored in plaintext.** A DB leak would equal valid passes.

Trade-off: rotating `PASS_SIGNING_SECRET` invalidates every issued pass. This is documented.

## 8. Consistency: preventing duplicate or inconsistent records

| Risk | Defence |
|---|---|
| Two guards check in the same visit simultaneously | Inside a transaction: `UPDATE visits SET status='CHECKED_IN', ... WHERE id=$1 AND status='EXPECTED'`. If 0 rows are updated, the API returns `409 VISIT_ALREADY_CHECKED_IN`. Only one request can win the row lock. |
| Same visitor checked in twice at one property via two different visits | **Partial unique index** `UNIQUE (visitor_id, property_id) WHERE status = 'CHECKED_IN'`. It is written as raw SQL in a Prisma migration, because Prisma's schema language does not express partial indexes. This is good migration practice. |
| Two active passes for one visit | Partial unique index `UNIQUE (visit_id) WHERE revoked_at IS NULL`. Reissuing runs revoke + create in one transaction. |
| Check-out before check-in, or a double check-out | Conditional update `WHERE status='CHECKED_IN'`. |
| Concurrent gate commands | Optimistic locking with `gateVersion` (§6.2). |
| Check-in succeeds but the audit write fails | The visit update, pass update, access event and audit log share **one transaction**. Gate opening happens *after* commit. A gate fault never rolls back a valid check-in, and the guard is told the gate failed. |
| Bad references | Foreign keys everywhere, `onDelete: Restrict` for history tables. Users are deactivated, never hard-deleted. |

## 9. Web application design (Phase 3)

- **Next.js 16.5 App Router + TypeScript + Tailwind 4 + shadcn/ui** (CLI 4.x, `radix` base,
  `nova` preset). shadcn/ui copies components (built on Radix primitives) into the repo, so
  there is no runtime component library to keep in sync. Radix gives good accessibility by
  default. Forms use react-hook-form with the shared Zod schemas.
- **Client-side data fetching with TanStack Query** for the authenticated app. The access token
  lives in memory, so React Server Components cannot send it to the API. Authenticated
  pages are client components inside a server-rendered shell. This trades some SSR benefit
  for a much simpler and safer auth model.
- **Route protection is a UX convenience only.** `src/proxy.ts` (Next 16 renamed
  `middleware.ts` to `proxy.ts`; Node.js runtime only, **verified in Phase 3**) redirects to
  `/login` when the `sg_session` marker cookie is missing. The refresh cookie itself can't be
  used for this: its `Path=/api/v1/auth` means page requests never carry it. The real
  enforcement is the API.
- **Dev proxy:** `next.config` rewrites `/api/:path*` → `API_INTERNAL_URL`. The browser
  therefore sees one origin in development, matching production behind Nginx.
- Route groups (as built): `(auth)/login` and one `(app)` group for every signed-in page
  (`dashboard`, `visits`, `visitors/[id]`, `properties/[id]`, `users`, `my-visits`,
  `my-visits/new`). Navigation and a `RoleGate` per page adapt to the role. One group replaced
  the planned `(admin)`/`(resident)` split because the layout is identical. Gates, incidents,
  restrictions, audit logs and `passes/[id]` arrive in Phase 5.
- **Cache Components + Partial Prefetching** are on (create-next-app 16.5 defaults; standard in
  the next major). Consequence: URL hooks (`usePathname`, `useParams`, `useSearchParams`) must
  be inside `<Suspense>`. The `(app)` layout provides one boundary for all signed-in pages.
  Layouts must always render `{children}` (Next's dev-mode instant-navigation validation), so
  session and role states are shown by each page's `RoleGate`, not by the layout.
- `output: 'standalone'` for a small Docker image (Phase 7).

## 10. Mobile application design (Phase 4)

- **Expo SDK 58, React Native 0.88, Expo Router** (file-based routes in `apps/mobile/app/`).
- Runs in **Expo Go** during development, so no Android Studio or Xcode is needed. Expo Go
  includes `expo-camera` and `expo-secure-store`. A development build is needed only if a
  module outside Expo Go is added later.
- Screens: `(auth)/login`, then tabs: `home` (summary + quick actions), `scan` (CameraView
  QR → verdict → check in/out), `visitors` (active list, search, check-out), `register`
  (walk-in form), `gate` (state + controls), `incidents/new`, `profile`.
- **API URL** comes from `EXPO_PUBLIC_API_URL`. It must be the PC's **LAN IP**, because
  `localhost` on the phone means the phone itself. This is the classic failure, and it is
  covered in the troubleshooting guide.
- An API client wrapper handles automatic refresh on `401 TOKEN_EXPIRED`, with a single
  in-flight refresh promise so parallel requests don't race and trigger reuse detection.
- TanStack Query is used here too. It is the same mental model as on the web.
- **Online-only.** Guards need the current state of passes and gates. Offline-first sync with
  conflict resolution is a large problem in its own right and out of scope.

## 11. Observability

- **pino** JSON logs to stdout (12-factor). Docker or PM2 collects them, so no log files are
  managed by the app.
- **pino-http** logs every request. `redact` covers `req.headers.authorization`,
  `req.headers.cookie`, `res.headers["set-cookie"]`, `*.password`, `*.refreshToken`,
  `*.accessToken` and `*.payload`.
- **Request ID:** taken from Nginx's `X-Request-Id` or generated by the API. It is returned in
  the response header and in error bodies, and it is printed on every log line.
- **Health:** `GET /api/v1/health/live` is process-only, used for restart decisions.
  `GET /api/v1/health/ready` checks `SELECT 1` against the DB and is used for deploy checks and
  for the Compose `depends_on: condition: service_healthy` setting.
- **Graceful shutdown:** on SIGTERM (which `docker stop` and `pm2 reload` send), stop accepting
  connections, finish in-flight requests, disconnect Prisma, and exit.

## 12. Deployment topology

### 12.1 Primary: Docker Compose on the VPS (Phases 7–8)

| Service | Image | Ports | Notes |
|---|---|---|---|
| `nginx` | `nginx:1.30-alpine` | **80, 443 published** | Mounts config and certificates. The only public service. |
| `web` | `ghcr.io/<you>/securegate-web:<sha>` | 3000 internal | Next.js standalone, non-root user. |
| `api` | `ghcr.io/<you>/securegate-api:<sha>` | 4000 internal | Node 24 slim, non-root. Healthcheck on `/health/ready`. |
| `migrate` | same API image, `migrate` target | none | One-shot `prisma migrate deploy`. `api` waits for it with `service_completed_successfully`. |
| `postgres` | `postgres:18` | **not published** | Named volume. Healthcheck `pg_isready`. |

All services use `restart: unless-stopped`. Two networks: `edge` (nginx, web, api) and
`backend` (api, migrate, postgres). Postgres is unreachable even from the Nginx container.

**TLS:** Let's Encrypt via certbot using the webroot challenge, with certificates mounted
read-only into Nginx. The exact approach is chosen in Phase 8 (certbot on the host vs. a
certbot container). Either way, renewal plus an Nginx reload is automated.

### 12.2 Separate exercise: PM2 on bare Linux (Phase 9)

```
Browser → Nginx (installed via apt, systemd service) → 127.0.0.1:4000 (Node via PM2) → Postgres
```

The exercise runs on a **disposable** VPS or in WSL, not alongside the Docker stack. PM2 runs
`node dist/server.js` from `infrastructure/pm2/ecosystem.config.cjs`. `pm2 startup` + `pm2 save`
make it survive reboots. **PM2 is never used inside Docker.** In Docker, the container runtime
already restarts crashed processes.

## 13. CI/CD overview (Phase 9)

```mermaid
flowchart LR
  PR[Pull request / push] --> CI["ci.yml<br/>install · lint · typecheck<br/>test (Postgres service) · build"]
  CI -->|main only, success| BUILD["deploy.yml<br/>build images · tag :sha<br/>push to GHCR"]
  BUILD --> SSH["SSH to VPS (deploy user, key in GH secrets)<br/>compose pull → migrate → up -d"]
  SSH --> HC{health check<br/>/api/v1/health/ready}
  HC -->|fail| RB[documented rollback:<br/>IMAGE_TAG=previous sha → up -d]
```

Production credentials and the actual remote deployment are configured by you, with
approval, in Phase 9. Images are tagged with the git SHA, which makes rollback "deploy the
previous SHA".

## 14. Key decisions and trade-offs

| Decision | Chosen | Alternatives | Why |
|---|---|---|---|
| Architecture | Modular monolith | Microservices | One team, one deployable, one database. Feature modules give the boundaries without network calls. |
| API framework | Express 5 | Fastify, NestJS | Required by the brief, and the most transferable. Express 5 finally handles async errors natively. |
| ORM | Prisma 7 | Drizzle, Kysely, raw `pg` | Required. Migrations, typed client and Studio are good for learning. Raw SQL where Prisma can't express something (partial indexes, analytics). |
| Validation | Zod 4, shared between apps | Joi, class-validator | One schema validates API input, types the clients, and generates OpenAPI (`@asteasolutions/zod-to-openapi`, which supports zod ^4). |
| Tokens | JWT access + opaque rotating refresh | Server sessions; JWT refresh | See §5. Opaque refresh tokens can be revoked and are stored hashed. |
| Web token storage | Memory + HttpOnly cookie | Everything in localStorage; access token in a cookie | localStorage is readable by any XSS. An access token in a cookie needs CSRF tokens on every mutation. |
| Per-request DB user load | Yes | Trust the JWT for 15 min | Immediate deactivation is worth one indexed query. |
| QR payload | HMAC-signed pass ID | JWT; random code | See §7. |
| Gate timers | In-process `setTimeout` + boot recovery | A job queue (BullMQ + Redis) | No extra infrastructure. A single API instance is an explicit constraint. |
| Live updates | Polling (2–3 s) | WebSockets, SSE | Polling is trivial behind Nginx and good enough for a gate screen. SSE is a documented future improvement. |
| Pagination | Offset (`page`, `pageSize` ≤ 100) | Cursor | Admin tables need "page N of M". Cursor pagination is mentioned for the audit log if it grows large. |
| Rate-limit store | In-memory | Redis | Resets on restart and isn't shared across instances. Acceptable with one instance; noted as a scaling limit. |
| Testing | Vitest + Supertest against a **real** Postgres | Mocked Prisma | Duplicate check-in protection lives in the DB (locks, partial indexes). Mocks cannot test it. |
| Local Docker | Docker Desktop (WSL 2 backend) | Docker Engine inside WSL | Easiest with a Windows-hosted repo. Free for personal and learning use (see 02-local-development). Docker Engine is installed manually on the VPS anyway, so you learn both. |
| Registry | GitHub Container Registry | Docker Hub | Same place as the code. Uses `GITHUB_TOKEN` in Actions. Free for public images. |
| Deploy mechanism | Push over SSH from Actions | Pull agent (Watchtower), self-hosted runner | Explicit and auditable, and it teaches SSH. |
| OS (WSL + VPS) | Ubuntu 24.04 LTS | Ubuntu 26.04 LTS | Identical locally and remotely, very widely documented, supported until 2029. 26.04 is a reasonable later upgrade. |

## 15. Compatibility concerns (verified 2026-12-02)

These were checked against the npm registry, Docker Hub and official docs during Phase 1.

1. **Node.js must be upgraded.** Installed: v20.17.0. Expo SDK 58 requires
   `^22.13 || ^24.3 || ^26`. Vitest 5 requires `^22.12 || ^24 || >=26`. Prisma 7 requires
   `^20.19 || ^22.12 || >=24`. Node 20 is also past end-of-life (April 2026).
   **Decision: Node 24 LTS** (v24.23.0 at the time of writing) locally, in Docker
   (`node:24-trixie-slim`) and on the VPS. Node 26 is also LTS, but 24 has the broadest
   tool support today.
2. **TypeScript 7.0 is npm's `latest`, but don't use it.** typescript-eslint 8.74 declares
   `typescript >=4.8.4 <6.1.0`. TypeScript 7 is the native (Go) compiler, and the tools that
   call the TS API may not support it yet. **Pin 6.0.3** via the pnpm catalog.
3. **Prisma's `latest` tag points to an 8.0 release candidate** (`8.0.0-rc.40` on 2026-12-07). Pin
   `prisma`, `@prisma/client` and `@prisma/adapter-pg` at **7.10.1**. Prisma 7 changes that
   affect us (**verified against the Prisma docs and in practice, Phase 2**):
   - Generator `provider = "prisma-client"` with a required `output` (we use
     `src/generated/prisma`). The client is no longer in `node_modules`.
   - **Driver adapter required:** `new PrismaClient({ adapter: new PrismaPg({ connectionString }) })`.
     Pool and timeout defaults now come from `pg`, so connection timeouts are set explicitly.
   - **`prisma.config.ts` holds the datasource URL** and the seed command. `.env` is not
     auto-loaded; our config loads the repo-root `.env` with dotenv.
   - Generator options `moduleFormat = "esm"` and `importFileExtension = "js"` make the
     generated client fit our NodeNext + tsc setup. It also works with tsx and Vitest.
   - Partial indexes are supported with the `partialIndexes` preview feature. We use it
     instead of hand-written SQL.
   - Prisma 7 is ESM. `migrate dev` no longer runs `generate` or seeding automatically, so
     both are explicit steps in our scripts.
4. **React must be identical across the monorepo.** Expo 58 pins `react@19.3.0`, while npm
   `latest` is 19.3.1. Next 16 accepts `^19`. A duplicate React causes runtime errors in RN.
   **Pinned to 19.3.0 in the pnpm catalog.** We check with `pnpm why react` in Phase 4.
5. **Expo + pnpm monorepo.** Supported with isolated installs since SDK 54. Metro monorepo
   config is automatic with `expo/metro-config`. The fallback is `nodeLinker: hoisted`.
   Expo-managed packages are always added with `npx expo install` so versions match SDK 58.
6. **pnpm 10 blocks dependency install scripts by default.** Phase 2 checked each blocked
   script (`argon2`, `esbuild`, `prisma`, `@prisma/engines`, `@scarf/scarf`) and none is
   needed. argon2 ships prebuilt binaries, and the Prisma CLI fetches its engine on first use.
   They are listed under `ignoredBuiltDependencies` in `pnpm-workspace.yaml`, with the reason
   for each.
   pnpm 12 is the latest major, but we stay on the installed 10.34.5, pinned via `packageManager`.
7. **`argon2` is a native addon.** It ships prebuilt binaries for Windows x64 and Linux glibc
   and musl. We use **Debian slim** Node images (glibc) rather than Alpine for the API, to
   avoid musl and toolchain surprises.
8. **PostgreSQL 18 Docker image volume path.** Starting with 18, the image's data directory
   layout changed: the volume mounts at `/var/lib/postgresql`, not `/var/lib/postgresql/data`
   (**verified in Phase 2**: the 18 Dockerfile declares `VOLUME /var/lib/postgresql` and
   `PGDATA=/var/lib/postgresql/18/docker`). Postgres 19 also exists, but it is new, so we
   choose 18.
   **Local port:** the developer PC already runs a native PostgreSQL 17 Windows service on
   5432, so `docker-compose.dev.yml` publishes the container on **127.0.0.1:5433**.
9. **Phone ↔ PC networking.** The phone must reach `http://<PC-LAN-IP>:4000`. This requires
   both devices on the same Wi-Fi (guest networks often isolate clients), and a Windows
   Firewall inbound rule for TCP 4000 on the *Private* profile. Cleartext HTTP is fine in
   Expo Go during development. Production uses HTTPS.
10. **Expo Go must support SDK 58.** The store version of Expo Go supports the newest SDK
    only. If your installed Expo Go is older, update it from the store.
11. **Windows specifics.**
    - In Windows PowerShell 5.1, `curl` is an alias for `Invoke-WebRequest`. Always type
      `curl.exe`.
    - CRLF line endings break shell scripts and Dockerfiles. `.gitattributes` forces LF.
    - Docker Desktop requires WSL 2 and hardware virtualisation enabled in the BIOS/UEFI.
12. **Express 5 path syntax.** Express 5 uses `path-to-regexp` v8, so wildcards must be
    named (`/*splat`) and optional segments use braces. Rejected promises propagate to the
    error handler automatically.
13. **Next.js 16** defaults to Turbopack and renames `middleware.ts` to `proxy.ts`
    *(verify in Phase 3)*.
14. **Corepack.** It is bundled with Node 24 but removed from Node 25+. We don't depend on
    it: pnpm is installed globally with npm, and `packageManager` documents the version.
