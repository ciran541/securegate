# Implementation Plan

Ten phases. Each phase ends with a review gate: a summary, decisions, files changed,
**tests actually run**, known issues, commands to run, hands-on tasks, a tracker update and a
suggested commit message. **Work on the next phase starts only after your approval.**

Legend: 🤖 = Claude implements · 🧑 = you perform (learning task, guided by the docs) ·
📄 = documentation produced.

---

## Phase 1: Requirements, architecture, repository setup ✅ (approved 2026-12-07)
- 🤖 Requirements ([00](00-project-overview.md)), architecture ([01](01-architecture.md)),
  data model ([design/data-model](design/data-model.md)), API catalogue ([design/api-design](design/api-design.md)).
- 🤖 Root workspace files: `package.json`, `pnpm-workspace.yaml` (with catalog),
  `tsconfig.base.json`, `.node-version`, `.gitignore`, `.gitattributes`, `.editorconfig`,
  `.env.example`, `README.md`, `CLAUDE.md`.
- 📄 [02-local-development](02-local-development.md) (tool installation part),
  [15-hands-on-learning-tracker](15-hands-on-learning-tracker.md).
- 🧑 Install and verify Node 24, WSL 2 + Ubuntu, Docker Desktop, Expo Go, VS Code
  extensions, `git init` and the first commit.

## Phase 2: PostgreSQL, Express API, authentication & authorisation ✅ (approved 2026-12-08)
- 🤖 `docker-compose.dev.yml` (Postgres 18 bound to `127.0.0.1:5432`, named volume, health check).
- 🤖 `packages/shared`: enums, error codes, Zod request schemas.
- 🤖 `apps/api` skeleton: env validation, pino logging + redaction, request IDs, helmet,
  CORS, rate limiting, error handler, health endpoints, graceful shutdown.
- 🤖 Prisma 7 schema for **all** entities, the initial migration plus a raw-SQL migration for
  partial indexes and CHECK constraints, and an idempotent fictional seed.
- 🤖 Auth module (login, refresh rotation with reuse detection, logout, me, change-password),
  `authenticate`/`authorize` middleware, and the scope helpers.
- 🤖 Users, properties, units and checkpoints modules. OpenAPI + Swagger UI.
- 🤖 Tests: auth flows, RBAC matrix, property scope, validation errors (Vitest + Supertest,
  real Postgres test DB).
- 📄 [02-local-development](02-local-development.md) (running the stack),
  [03-database-and-migrations](03-database-and-migrations.md),
  [04-rest-api-and-authentication](04-rest-api-and-authentication.md).
- 🧑 Start Postgres in Docker, create and apply a migration yourself, inspect rows with
  `psql`, and exercise the login/refresh/logout flow with `curl.exe`.

## Phase 3: Next.js administration dashboard ✅ (approved 2026-12-08)
- 🤖 `create-next-app` scaffold (🧑 you run the scaffold command), Tailwind 4, shadcn/ui,
  TanStack Query, the auth context with in-memory token + silent refresh, the dev proxy
  rewrite, and route protection.
- 🤖 Layout with sidebar. Pages: dashboard (placeholder cards wired to `/dashboard/summary`),
  users, properties/units/checkpoints, visitors, visits table (search, filters, pagination),
  resident "My visits" and pre-registration.
- 🤖 Loading, empty, error and success states, and accessible forms.
- 📄 Web section of 02 and auth notes in 04.
- ➕ *Added during the phase:* the API's visitors and visits endpoints (list, create, edit,
  cancel), needed by these pages, and the `sg_session` marker cookie for `proxy.ts`.
- 🧑 Log in as each role and confirm that the API (not just the UI) blocks forbidden actions.

## Phase 4: React Native & Expo guard app
- 🧑 Run `create-expo-app` into `apps/mobile` and start it on your phone with Expo Go.
- 🤖 Expo Router structure, login with SecureStore, an API client with single-flight
  refresh, the home dashboard, active visitors, the walk-in registration form, visitor search,
  manual check-in/out, and the profile/logout screen.
- 🤖 Monorepo checks: `pnpm why react`, `expo-doctor`, and the hoisted fallback if needed.
- 📄 [05-react-native-and-expo](05-react-native-and-expo.md).
- 🧑 Configure the LAN IP and firewall, connect the phone to the local API, and debug a
  failed connection on purpose.

## Phase 5: QR visitor passes, gate simulation, incidents
- 🤖 Pass issue, revoke, reissue, QR SVG endpoint, HMAC signing, the verify endpoint,
  access events, and restrictions.
- 🤖 Check-in and check-out transactions with conditional updates. Walk-in "check in now".
- 🤖 Gate state machine (pure) + simulator (timers, optimistic locking, fault injection,
  boot recovery) + gate commands and events.
- 🤖 Incidents module and visitor restrictions module. Dashboard analytics queries (real SQL).
- 🤖 Web: the resident pass page with QR, the gate monitor, incidents review, restrictions,
  audit logs, and dashboard charts.
- 🤖 Mobile: the QR scanner (`expo-camera` CameraView), verdict screen, gate controls, and
  incident report form.
- 🧑 Scan a pass from the web page with your phone. Trigger each denial scenario.

## Phase 6: Testing, security hardening, documentation
- 🤖 Fill test gaps: pass expiry and not-yet-valid, revoked passes, concurrent duplicate
  check-in (parallel requests), check-out rules, the gate transition table, restrictions,
  incident permissions, and the validation edge cases.
- 🤖 Security review against the checklist: headers, CORS, cookie flags, log redaction,
  rate limits, env validation, a dependency audit (`pnpm audit`), and the Swagger exposure
  decision.
- 📄 [13-security-checklist](13-security-checklist.md), and a manual mobile test script.
- 🧑 Run the full test suite yourself. Read one failing test, then make it pass.

## Phase 7: Docker & local infrastructure
- 🤖 `infrastructure/docker/api.Dockerfile` (multi-stage, pnpm deploy, non-root, `migrate`
  target) and `web.Dockerfile` (Next standalone, non-root). `.dockerignore`.
- 🤖 `docker-compose.yml`: nginx, web, api, migrate, postgres. Networks, volumes, health
  checks, restart policies. Local HTTP-only Nginx config.
- 📄 [06-docker-fundamentals](06-docker-fundamentals.md).
- 🧑 Build each image, run and inspect a container, bring up the full stack, inspect the
  networks and volumes, kill a container and watch it restart.

## Phase 8: Linux VPS, Nginx, HTTPS, production deployment
- 📄 [07-linux-and-ssh](07-linux-and-ssh.md), [08-nginx-reverse-proxy](08-nginx-reverse-proxy.md),
  [11-production-deployment](11-production-deployment.md).
- 🤖 Production Nginx config (HTTP→HTTPS redirect, TLS, proxy headers, timeouts, body size
  limit), the certbot approach, and production compose overrides.
- 🧑 **Requires your approval for any cost:** create the VPS, SSH keys, a non-root deploy
  user, UFW, Docker Engine, DNS, certificates, and the first manual deployment.

## Phase 9: PM2 exercise & CI/CD
- 🤖 `infrastructure/pm2/ecosystem.config.cjs`, and the bare-metal Nginx site config.
- 🤖 `.github/workflows/ci.yml` (lint, typecheck, test with a Postgres service, build) and
  `deploy.yml` (build → GHCR → SSH deploy → migrate → health check). The rollback procedure.
- 📄 [09-pm2-deployment](09-pm2-deployment.md), [10-github-actions-cicd](10-github-actions-cicd.md).
- 🧑 Run the API with PM2 on a disposable server or in WSL. Add the GitHub secrets yourself,
  trigger a deployment, and perform a rollback.

## Phase 10: Troubleshooting exercises, final verification, interview preparation
- 📄 [12-troubleshooting](12-troubleshooting.md) with reproducible local failure exercises:
  API down, bad env, DB unreachable, wrong port mapping, container restart, invalid JWT,
  Nginx 502, failed migration, failed CI build, and phone can't reach the API.
- 📄 [14-interview-preparation](14-interview-preparation.md), grounded in this codebase.
- 🧑 Work through the failure exercises, the backup/restore exercise, and the final
  end-to-end verification.

---

### Risk register

| Risk | Mitigation |
|---|---|
| Expo/pnpm isolated-install problems | `nodeLinker: hoisted` fallback, documented in `pnpm-workspace.yaml` |
| Prisma 7 ESM and generated-client paths behaving differently than expected | Verify against the Prisma docs at the start of Phase 2. Keep the API on plain `tsc` + NodeNext. |
| The phone can't reach the dev API | A dedicated troubleshooting section, plus a `/health/live` check from the phone's browser first |
| VPS cost | Phase 8 needs an explicit go-ahead. Everything up to Phase 7 is free and local. |
| Scope creep | Out-of-scope list in 00-project-overview §5 |
