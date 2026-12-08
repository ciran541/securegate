# SecureGate: Visitor & Access Management System

SecureGate is a visitor and access management platform for security teams at residential
buildings, offices and commercial properties.

- **Administrators** manage properties, checkpoints, users, restrictions and incidents from
  a web dashboard.
- **Security guards** use a native mobile app to register visitors, scan QR passes, check
  people in and out, and operate a simulated barrier gate.
- **Residents and employees** pre-register guests and issue temporary QR visitor passes
  from the web app.

All gate and access-control hardware is **simulated in software**. All people in seed data
are fictional.

> **Status:** Phase 3 delivered: the Express API (auth, roles and scope, users, properties,
> units, checkpoints, visitors, visits) on PostgreSQL, and the Next.js dashboard for admins,
> guards and residents. 209 automated tests. See [docs/implementation-plan.md](docs/implementation-plan.md).

## Quick start (Windows PowerShell)

```powershell
pnpm install
Copy-Item .env.example .env        # then fill in the secrets (see docs/03 §2)
pnpm db:up                         # PostgreSQL 18 in Docker on 127.0.0.1:5433
pnpm --filter @securegate/api db:deploy
pnpm --filter @securegate/api db:seed
pnpm dev:api                       # http://localhost:4000/api/docs
pnpm dev:web                       # second terminal: http://localhost:3000
```

## Repository layout

```text
securegate/
├── apps/
│   ├── api/          Express 5 + TypeScript REST API, Prisma 7  (Phase 2)
│   ├── web/          Next.js 16 admin & resident dashboard     (Phase 3)
│   └── mobile/       Expo SDK 58 guard app                     (Phase 4)
├── packages/
│   └── shared/       Zod schemas, enums, error codes           (Phase 2)
├── infrastructure/
│   ├── docker/       Dockerfiles                               (Phase 7)
│   ├── nginx/        Reverse proxy config                      (Phase 7–8)
│   └── pm2/          PM2 ecosystem file                        (Phase 9)
├── docs/             Learning guides and design docs
├── scripts/          Backup/restore and helper scripts
├── .github/workflows CI/CD                                     (Phase 9)
├── docker-compose.yml        production stack                  (Phase 7)
├── docker-compose.dev.yml    local Postgres only               (Phase 2)
├── pnpm-workspace.yaml
└── CLAUDE.md                 project rules for AI-assisted development
```

## Documentation

| Doc | Purpose |
|---|---|
| [00-project-overview](docs/00-project-overview.md) | Requirements, roles, permissions and scope |
| [01-architecture](docs/01-architecture.md) | Architecture, key designs, trade-offs and compatibility notes |
| [design/data-model](docs/design/data-model.md) | Entities, relationships and constraints |
| [design/api-design](docs/design/api-design.md) | REST conventions and endpoint catalogue |
| [implementation-plan](docs/implementation-plan.md) | The ten phases and their deliverables |
| [02-local-development](docs/02-local-development.md) | Installing and verifying local tools; daily routine |
| [03-database-and-migrations](docs/03-database-and-migrations.md) | PostgreSQL in Docker, Prisma schema, migrations, seed, test DB |
| [04-rest-api-and-authentication](docs/04-rest-api-and-authentication.md) | Request flow, errors, tokens, roles and scope, validation, protections |
| [15-hands-on-learning-tracker](docs/15-hands-on-learning-tracker.md) | Tasks you perform yourself |

Guides 05–14 are written in the phase that implements their topic.

## Prerequisites (summary)

Node.js 24 LTS, pnpm 10, Git, Docker Desktop (WSL 2 backend), WSL 2 with Ubuntu 24.04, and
Expo Go on a phone. Full instructions are in
[docs/02-local-development.md](docs/02-local-development.md).
