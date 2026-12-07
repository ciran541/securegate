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

> **Status:** Phase 1 (requirements, architecture and plan) is complete. No application code
> exists yet. See [docs/implementation-plan.md](docs/implementation-plan.md).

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
| [02-local-development](docs/02-local-development.md) | Installing and verifying local tools |
| [15-hands-on-learning-tracker](docs/15-hands-on-learning-tracker.md) | Tasks you perform yourself |

Guides 03–14 are written in the phase that implements their topic.

## Prerequisites (summary)

Node.js 24 LTS, pnpm 10, Git, Docker Desktop (WSL 2 backend), WSL 2 with Ubuntu 24.04, and
Expo Go on a phone. Full instructions are in
[docs/02-local-development.md](docs/02-local-development.md).
