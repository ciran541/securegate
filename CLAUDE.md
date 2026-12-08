# CLAUDE.md — SecureGate project conventions

This file is read by Claude Code at the start of every session. It records the rules,
conventions and architectural decisions that every change in this repository must follow.
Keep it short and keep it current. Detailed reasoning lives in `docs/01-architecture.md`.

## What this project is

SecureGate is a visitor and access management system. It is a learning-focused portfolio
project with a production-grade structure. It has:

- `apps/api` — Express 5 + TypeScript REST API (`/api/v1`), Prisma 7, PostgreSQL 18
- `apps/web` — Next.js 16 admin + resident dashboard (Tailwind 4, shadcn/ui, TanStack Query)
- `apps/mobile` — Expo SDK 58 + Expo Router guard app (native, not a WebView)
- `packages/shared` — Zod schemas, enums and types shared by all apps
- `infrastructure/` — Dockerfiles, Nginx config, PM2 ecosystem file
- `docs/` — learning guides; they are a primary deliverable, not an afterthought

## Working agreement with the developer (most important)

1. **Work phase by phase** (see `docs/implementation-plan.md`). At the end of every phase,
   stop: summarise, list files changed, report tests *actually executed*, list known issues,
   give the commands to run, assign hands-on tasks, update
   `docs/15-hands-on-learning-tracker.md`, suggest a commit message, and **wait for approval**.
2. **The developer performs the learning tasks personally.** These include installing tools,
   running Expo on a phone, Docker, SSH, creating the VPS, Nginx, HTTPS, PM2, GitHub secrets,
   deployments, backups and rollbacks. Write the guide; do not perform the task unless the
   developer explicitly asks for help.
3. **Never mark a tracker task complete** until the developer confirms it.
4. **Never claim a test passed** unless it was executed in this session and its output was
   seen. Never fabricate deployment results.
5. **No external deployments, paid services, real credentials or destructive commands**
   without explicit approval (for example `prisma migrate reset`, `docker volume rm`,
   `docker compose down -v`, `git push --force` or `rm -rf`).

## Environments: never assume they are interchangeable

Label every command in the docs with the environment it runs in:

- **[Windows PowerShell]**: the developer's Windows 11 machine. Use `curl.exe`, not `curl`
  (in Windows PowerShell 5.1, `curl` is an alias for `Invoke-WebRequest`).
- **[WSL Ubuntu]**: the local Linux environment (Ubuntu 24.04 under WSL 2).
- **[VPS]**: the remote Ubuntu 24.04 server, reached over SSH.
- **[Container]**: inside a running Docker container (`docker compose exec ...`).

## Pinned versions (verified against the npm registry, 2026-12-02)

| Thing | Version | Why pinned |
|---|---|---|
| Node.js | 24 LTS (`.node-version`) | Expo 58 needs ^22.13/^24.3/^26; Vitest 5 needs ^22.12/^24; same major in Docker and on the VPS |
| pnpm | 10.34.5 (`packageManager`) | already installed; no reason to jump majors mid-project |
| TypeScript | 6.0.x | **not 7.x**: typescript-eslint 8.74 supports `<6.1.0` |
| Prisma / @prisma/client / @prisma/adapter-pg | 7.10.1 | npm `latest` tag for `prisma` is an 8.0 **RC**; do not use it |
| React / React DOM | 19.3.0 exactly | Expo SDK 58 pins 19.3.0; one React version across the monorepo |
| Expo SDK | 58 (react-native 0.88.1) | use `npx expo install` for Expo-managed packages, never plain `pnpm add` |
| Next.js | 16.5.x | `proxy.ts` (not middleware), Turbopack, Cache Components on: URL hooks need `<Suspense>` |
| Express | 5.x | |
| Zod | 4.x | |
| PostgreSQL | 18 (Docker image `postgres:18`) | 19 exists but is brand new; 18 is the conservative choice |
| Nginx | `nginx:1.30-alpine` (stable branch) | |

Shared versions live in the `catalog:` section of `pnpm-workspace.yaml`. Packages reference
them as `"react": "catalog:"`. Dependency install scripts are blocked by pnpm 10. Each one we
checked is listed under `ignoredBuiltDependencies` with a reason. Allow a new one only after
checking what it does.

## Architecture rules

- **Modular monolith.** No microservices, message brokers, Kubernetes, Redis or GraphQL.
- **API layering** (inside `apps/api/src/modules/<feature>/`):
  `*.routes.ts` (wiring + middleware) → `*.controller.ts` (HTTP in/out only) →
  `*.service.ts` (business rules, transactions, authorisation scope) → Prisma client.
  There is no repository layer on top of Prisma. Complex or raw SQL goes in `*.queries.ts`.
- **Validation:** every request body, query and params is validated with Zod by the
  `validate()` middleware. Request schemas that clients also need live in `packages/shared`.
  Controllers read parsed input with `input(req, 'body' | 'query' | 'params', Schema)`
  (Express 5's `req.query` is read-only, so nothing is written back onto it).
- **Services** take a `RequestContext` (`{ actor, ip, requestId }`) built by
  `requestContext(req)`, never `req`/`res`. They return plain DTOs mapped by a `toXDto()`
  function (dates as ISO strings, never `passwordHash`). Writes call `writeAudit(tx, …)`
  inside the same transaction.
- **Authorisation is server-side.** Role checks happen in route middleware (`authorize()`).
  Property and ownership scope is checked in services. A resource outside the caller's
  scope returns **404**, not 403, so its existence is not leaked. Hiding UI is never enough.
- **Responses:** success is `{ data, meta? }`; errors are
  `{ error: { code, message, details?, requestId } }`. Error codes are `UPPER_SNAKE_CASE`
  constants defined in `packages/shared`.
- **Web app:** signed-in pages are client components using TanStack Query hooks from
  `apps/web/src/lib/api/queries.ts`. Only `lib/api/client.ts` calls `fetch`. The access token
  stays in memory; never put tokens in localStorage or Next.js server code.
- **Status changes that must not race** (check-in, check-out, gate transitions) use a
  conditional update (`WHERE status = <expected>`) inside a transaction, backed by DB
  constraints. Never read-then-write without a guard.
- **Time:** store `timestamptz` in UTC. "Today" is calculated in the property's time zone.
- **Gate hardware is simulated in software only.** No real device control.

## Security rules

- Passwords are hashed with Argon2id (`argon2` package).
- Access JWT: 15 minutes, HS256 via `jose`. Refresh tokens are opaque random values,
  **stored hashed**, rotated on every use, with reuse detection that revokes the whole family.
- Web: the access token is held in memory only. The refresh token is in an `HttpOnly; Secure;
  SameSite=Strict` cookie scoped to `/api/v1/auth`. Mobile: tokens are stored in Expo SecureStore.
- Never log passwords, tokens, cookies, `Authorization` headers or QR payloads. Pino `redact`
  is configured for these.
- All env vars are validated at startup (`apps/api/src/config/env.ts`). Missing or invalid
  values stop the process.
- Never commit `.env` files, keys or real secrets. `.env.example` holds placeholders only.
- Use only fictional people, phone numbers and emails in seeds and tests.

## Code conventions

- TypeScript `strict` everywhere. No `any` without a comment explaining why.
- The API is ESM (`"type": "module"`, `module: NodeNext`); relative imports use `.js` extensions.
- Files: `kebab-case.ts`. React components: `PascalCase.tsx`. DB tables: Prisma models in
  PascalCase, mapped to snake_case tables with `@@map`.
- Line endings are LF (enforced by `.gitattributes`). This matters for shell scripts and Dockerfiles.
- Prefer clear, boring code over clever abstractions. Do not add dependencies without a reason.

## Local setup facts

- **One `.env` in the repo root** feeds Docker Compose, the API, the Prisma CLI, the seed and
  the tests. It is git-ignored. Never print or commit its values.
- The dev database is Docker `postgres:18` on **127.0.0.1:5433** (this PC already runs a native
  PostgreSQL 17 Windows service on 5432; never touch it). Tests use `securegate_test`.
- Windows PowerShell 5.1 mangles quotes in JSON passed to `curl.exe -d`. In docs, send JSON
  from a file with `--data-binary "@file.json"`.

## Commands (root)

```
pnpm install            # install all workspaces (+ builds packages/shared, generates Prisma client)
pnpm db:up | db:down    # start / stop the dev database (docker-compose.dev.yml)
pnpm dev:api            # build shared, run the API with tsx watch on :4000
pnpm dev:web            # build shared, run Next.js on :3000 (rewrites /api/* to :4000)
pnpm lint | typecheck | test | build   # run across all workspaces (API tests need the DB up)
pnpm --filter @securegate/api <script> # one workspace: db:deploy, db:migrate, db:seed, db:studio…
```

## Documentation rule

Docs must describe the **actual** implementation: real file paths, real commands and real
ports. When code changes behaviour, update the matching guide in the same change.

**Writing style for guides and explanations:** simple and practical. Start with a concrete
SecureGate example ("guard scans a QR → API checks it → gate opens") before any general
concept. Relate new ideas to React, Next.js or Supabase. Define jargon in one plain sentence
the first time it appears. Put "what you do and what you'll see" first, and "how it works
internally" afterwards. Avoid stacked abstractions, especially early in a topic.
