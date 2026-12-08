# 15 — Hands-on Learning Tracker

These are the tasks **you perform personally**. Claude writes the guides and explains, but
does not run these for you unless you explicitly ask for help with a specific step.

**Status rules**
- ⬜ Not started · 🟡 In progress · ✅ Done · ⏭️ Skipped (with a reason)
- A task becomes ✅ **only after you confirm it** (for example by saying "T-03 done"). Claude
  then records the date. Claude never marks a task done on its own.
- "Verify" is the evidence that proves completion. Being able to show it is the point.

_Last updated: 2026-12-08 (Phase 3). Confirmed: T-01 to T-04, T-12._

---

## Phase 1: Local tooling

| ID | Task | Guide | What you should learn | Verify | Status | Confirmed |
|---|---|---|---|---|---|---|
| T-01 | Upgrade Node.js to 24 LTS and confirm pnpm still works | [02 §Step 1](02-local-development.md#step-1-upgrade-nodejs-to-24-lts) | How Node versions affect package compatibility (`engines`), and how PATH and global packages work on Windows | `node --version` → `v24.x`, `pnpm --version` → `10.34.5` | ✅ | 2026-12-07 |
| T-02 | Configure Git, `git init`, make the Phase 1 commit | [02 §Step 2](02-local-development.md#step-2-configure-git) | How `.gitignore` and `.gitattributes` protect secrets and line endings | `git log --oneline` shows 1 commit. `git ls-files` lists no `.env`. | ✅ | 2026-12-07 |
| T-03 | Install WSL 2 + Ubuntu 24.04 | [02 §Step 3](02-local-development.md#step-3-install-wsl-2-with-ubuntu-2404) | What WSL 2 is (a real Linux kernel in a VM) and how the filesystems map | `wsl -l -v` shows `Ubuntu-24.04 … 2`. `lsb_release -a` shows 24.04. | ✅ | 2026-12-07 |
| T-04 | Install Docker Desktop with WSL integration | [02 §Step 4](02-local-development.md#step-4-install-docker-desktop) | That the Docker CLI is a client and the engine runs in a Linux VM | `docker version` shows Client **and** Server. `hello-world` runs from PowerShell **and** WSL. | ✅ | 2026-12-07 |
| T-05 | Install or update Expo Go on your phone | [02 §Step 5](02-local-development.md#step-5-install-expo-go-on-your-phone) | What Expo Go contains, and why the SDK version must match | Expo Go is installed and updated (SDK support confirmed in Phase 4) | ⬜ | |
| T-06 | Install the recommended VS Code extensions | [02 §Step 6](02-local-development.md#step-6-vs-code-extensions) | The editor tooling for this stack | Extensions listed as installed | ⬜ | |
| T-07 | Run the Phase 1 Docker/WSL exercises | [02 §12](02-local-development.md#12-hands-on-exercise) | Images vs containers, and what process isolation means | You can answer the questions in [02 §13](02-local-development.md#13-questions-you-should-be-able-to-answer) | ⬜ | |

> **How T-01 to T-04 were done:** at your request, Claude ran the installs (Node 24 via winget,
> Git setup and the first commit, the WSL features, the Ubuntu 24.04 install and the Docker Desktop install).
> You created the Linux user, accepted the Docker licence and ran the T-03/T-04 checks yourself.
> If you want the hands-on practice later, repeat the T-03/T-04 checks in a fresh terminal and read [02 §Step 3–4](02-local-development.md#step-3-install-wsl-2-with-ubuntu-2404).

## Phase 2: Database & API

| ID | Task | Guide | What you should learn | Verify | Status | Confirmed |
|---|---|---|---|---|---|---|
| T-08 | Start PostgreSQL with `docker-compose.dev.yml` | [03 §7 T-08](03-database-and-migrations.md#t-08-start-postgresql-with-docker-compose) | Port publishing to `127.0.0.1`, named volumes, health checks, and why `POSTGRES_PASSWORD` only applies on first start | `docker compose -f docker-compose.dev.yml ps` shows `(healthy)` and `127.0.0.1:5433->5432/tcp`. Data survives `pnpm db:down` / `pnpm db:up`. | 🟡 | |
| T-09 | Create and apply a database migration yourself (add a column, migrate, generate), then undo it cleanly | [03 §7 T-09](03-database-and-migrations.md#t-09-create-and-apply-a-migration-yourself) | How `prisma migrate dev` diffs the schema, writes SQL, and records it in `_prisma_migrations`. What drift is. When `migrate reset` is acceptable. | A new folder in `prisma/migrations/`. The column is visible in `\d properties`. Afterwards `db:status` on `main` says up to date. | ⬜ | |
| T-10 | Inspect PostgreSQL records with `psql` inside the container | [03 §7 T-10](03-database-and-migrations.md#t-10-inspect-the-database-with-psql) | Querying and inspecting the schema directly. Watching a CHECK constraint refuse bad data. | `\dt` lists 15 tables. A `GROUP BY status` query on `visits`. The CHECK violation error. | ⬜ | |
| T-11 | Test the REST API with `curl.exe`: login → protected route → expiry → refresh → reuse an old refresh token → logout → web cookie flow | [04 §8](04-rest-api-and-authentication.md#8-hands-on-t-11-the-whole-token-lifecycle-with-curlexe) | Bearer tokens, status codes, refresh rotation, reuse detection, cookie flags | You observe 200, 403, 401 `TOKEN_EXPIRED`, 401 `REFRESH_TOKEN_REUSED`, 204 and 403 `ORIGIN_NOT_ALLOWED` at the right steps | ⬜ | |

> **T-08 so far (2026-12-08):** you created `.env` and ran the first `up -d` yourself. The
> container started before `.env` was filled in, so the database kept the placeholder
> password. At your request, Claude generated new secrets into `.env` (without displaying
> them) and recreated the empty volume (`down -v`, `up -d`). Remaining for you: steps 3–4 of
> [03 §7 T-08](03-database-and-migrations.md#t-08-start-postgresql-with-docker-compose)
> (inspect the volume, prove the data survives a restart). Then confirm T-08.

## Phase 3–5: Web & mobile

| ID | Task | What you should learn | Verify | Status | Confirmed |
|---|---|---|---|---|---|
| T-12 | Scaffold the Next.js app with `create-next-app`, then run it | What the scaffold generates, and the App Router layout ([02 §15](02-local-development.md#15-running-the-web-dashboard-phase-3)) | `pnpm dev:web` serves `http://localhost:3000`. You log in as admin, guard and resident and see different menus. | ✅ | 2026-12-08 |
| T-13 | Prove that backend authorisation works without the UI: call an admin endpoint with a resident token | Why hiding UI is not security ([04 §12](04-rest-api-and-authentication.md#hands-on-t-13-prove-the-api-protects-itself-without-any-ui)) | `curl.exe` returns **403** for `/users` and **404** for another resident's visit | ⬜ | |
| T-14 | Set up the Expo development environment and scaffold `apps/mobile` | Expo CLI, Metro, Expo Router, app config | `npx expo start` shows a QR code; `npx expo-doctor` passes | ⬜ | |
| T-15 | Run the mobile app on your phone | The dev loop: Metro bundle → Expo Go, and fast refresh | The login screen renders on the phone, and an edit appears live | ⬜ | |
| T-16 | Connect the mobile app to the local backend (LAN IP + firewall rule) | Why `localhost` fails on a phone; Windows Firewall profiles | The phone browser opens `http://<LAN-IP>:4000/api/v1/health/live`; the app logs in | ⬜ | |
| T-17 | Scan a QR pass shown on the web app and walk through the denial scenarios | The QR → verify → check-in → gate flow end to end | Check-in succeeds once, the second scan shows "already checked in", and an expired pass is denied | ⬜ | |

> **How T-12 was done (2026-12-08):** you ran `create-next-app` yourself. Claude wired it into
> the monorepo. You then ran the API and the website side by side, fixed an `ECONNREFUSED`
> (the API wasn't running), and logged in as admin, guard and resident.

## Phase 6–7: Testing & Docker

| ID | Task | What you should learn | Verify | Status | Confirmed |
|---|---|---|---|---|---|
| T-18 | Run the full automated test suite and read one integration test | How tests use a real database | `pnpm test` output (you paste the summary) | ⬜ | |
| T-19 | Build a Docker image (`api`) | Multi-stage builds, layers, cache, build context | `docker images` lists `securegate-api`; `docker history` shows the layers | ⬜ | |
| T-20 | Run and inspect a container | `run`, `ps`, `logs`, `exec`, `inspect`, env vars, port mapping | `docker exec` into it; `whoami` is **not** root | ⬜ | |
| T-21 | Start the complete stack with Docker Compose | Service dependencies, health checks, restart policies | `docker compose ps` shows everything healthy; the web UI works via Nginx at `http://localhost` | ⬜ | |
| T-22 | Inspect Docker networks and volumes | Internal DNS, network isolation, data persistence | `docker network inspect` shows postgres only on `backend`; data survives `down` + `up` | ⬜ | |

## Phase 8: VPS & production

> ⚠️ Creating a VPS costs money. This needs your explicit go-ahead at Phase 8.

| ID | Task | What you should learn | Verify | Status | Confirmed |
|---|---|---|---|---|---|
| T-23 | Create a Linux VPS (Ubuntu 24.04) | Provider choices, sizing, regions, cost | You can see the public IP in the provider console | ⬜ | |
| T-24 | Generate SSH keys (ed25519) and add the public key | Public/private key authentication | `~/.ssh/id_ed25519.pub` exists; the key is on the VPS | ⬜ | |
| T-25 | Connect to the VPS with SSH | The SSH handshake, `known_hosts`, `~/.ssh/config` | `ssh securegate` logs in without a password | ⬜ | |
| T-26 | Create a non-root `deploy` user; disable root and password login | Least privilege and `sshd_config` hardening | `ssh root@…` is refused; `deploy` can `sudo` | ⬜ | |
| T-27 | Configure the UFW firewall (22, 80, 443 only) | Default-deny firewalls | `sudo ufw status verbose` | ⬜ | |
| T-28 | Install Docker Engine on the VPS | The Docker apt repository and the `docker` group security implications | `docker run --rm hello-world` as `deploy` | ⬜ | |
| T-29 | Configure DNS records (if you have a domain) | A records and propagation | `nslookup <domain>` returns the VPS IP | ⬜ | |
| T-30 | Configure and test Nginx | `nginx -t`, reload vs restart, access/error logs | `curl.exe -I http://<domain>` is answered by Nginx | ⬜ | |
| T-31 | Configure HTTPS with Let's Encrypt | The ACME HTTP-01 challenge, renewal, HSTS | The browser padlock shows; `certbot renew --dry-run` succeeds | ⬜ | |
| T-32 | Deploy the application manually | `.env` on the server, `compose pull/up`, migrations | `https://<domain>/api/v1/health/ready` → 200 | ⬜ | |
| T-33 | Inspect production logs | `docker compose logs`, Nginx logs, finding a request ID | You trace one request from the Nginx log to the API log | ⬜ | |

## Phase 9: PM2 & CI/CD

| ID | Task | What you should learn | Verify | Status | Confirmed |
|---|---|---|---|---|---|
| T-34 | Run the API with PM2 behind Nginx (separate exercise, WSL or a disposable VPS) | Process management vs containers; `startup`/`save`; log rotation | `pm2 ls` shows the app online; it survives a reboot; Nginx proxies to it | ⬜ | |
| T-35 | Configure GitHub Actions secrets | Secret scoping, and why secrets are masked in logs | Secrets are listed (values hidden) in the repo settings | ⬜ | |
| T-36 | Trigger a CI/CD deployment | The workflow → registry → SSH → compose path | A green workflow run; the new SHA is running (`docker compose ps`) | ⬜ | |
| T-37 | Perform a deployment rollback | Immutable image tags; migration caveats | The previous SHA is running and healthy | ⬜ | |

## Phase 10: Operations & failure drills

| ID | Task | What you should learn | Verify | Status | Confirmed |
|---|---|---|---|---|---|
| T-38 | Diagnose a deliberately introduced application failure (local) | A systematic diagnosis method: symptom → hop → logs → root cause | You explain the root cause before reading the answer | ⬜ | |
| T-39 | Database backup and restore exercise | `pg_dump`/`pg_restore`, and testing restores | Restored DB row counts match the original | ⬜ | |
| T-40 | Complete the troubleshooting exercises in [12-troubleshooting](12-troubleshooting.md) | Common production failure modes | Each exercise ticked with your notes | ⬜ | |
| T-41 | Interview practice: explain SecureGate's architecture and trade-offs out loud | Communicating engineering decisions | You can answer the [14](14-interview-preparation.md) scenario questions without notes | ⬜ | |

---

## Notes and reflections (your own)

_Use this space for what surprised you, what broke, and how you fixed it. These notes are
excellent interview material._
