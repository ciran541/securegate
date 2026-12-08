# 03 — Database & Migrations (PostgreSQL 18 + Prisma 7)

> **Phase 2.** Covers the local database in Docker, the `.env` file, the Prisma schema,
> migrations, the seed data, the test database, and hands-on tasks **T-08 to T-10**.
> The schema's design decisions are explained in [design/data-model.md](design/data-model.md).

---

## Start here: one visit, three tables

Sarah (a resident) tells the system that her friend Ali is coming at 3pm. That one action
becomes rows in three tables:

```text
visitors        Ali Hassan, +1-303-555-0110                       ← the person (reused next time)
visits          Ali → Harbourview Tower, unit A-12-03, EXPECTED   ← this occasion
visitor_passes  valid 13:00–23:00, not revoked                    ← the QR credential
```

When the guard checks Ali in, the **same** `visits` row changes to `CHECKED_IN`, with the
time, checkpoint and guard filled in. Nothing is ever deleted. The history *is* the product.

The database lives in a Docker container on your PC. **Prisma** is the bridge between our
TypeScript code and that database:

- **`schema.prisma`**: you describe the tables in one file.
- **Migrations**: Prisma turns changes to that file into SQL files. A migration is one
  numbered SQL file that moves the database from one version to the next.
- **Prisma Client**: Prisma generates a typed client, so `prisma.visit.findMany()` has
  autocomplete and type checks.

*Compared with Supabase:* the Supabase dashboard's table editor and `supabase/migrations/`
do the same jobs. Here the schema file is the source of truth, and you never click to change
a table.

---

## 1. What runs where

```text
Windows (your PC)
├── API (Node, port 4000)  ──connects to──►  127.0.0.1:5433
│                                                 │  Docker publishes this port
└── Docker Desktop                                ▼
     └── container "securegate-dev-postgres-1"   postgres:18, listening on 5432 inside
          └── named volume "securegate-dev_pgdata" (the actual data files)
```

| Thing | Value | Why |
|---|---|---|
| Image | `postgres:18` (Debian trixie based) | Conservative choice; 19 is brand new |
| Host port | **5433** → container 5432 | Your PC already runs a **native PostgreSQL 17 Windows service** (`postgresql-x64-17`) on 5432. We leave it alone. |
| Bound to | `127.0.0.1` only | Only your PC can connect, not other devices on your Wi-Fi |
| Data | named volume `securegate-dev_pgdata`, mounted at `/var/lib/postgresql` | Survives container restarts and re-creation. (PostgreSQL 18 images use this path. Older versions used `/var/lib/postgresql/data`.) |
| Databases | `securegate` (development), `securegate_test` (automated tests) | Tests wipe their database, so they get their own |

Definition: **[docker-compose.dev.yml](../docker-compose.dev.yml)**.

## 2. The `.env` file (one file for everything)

Copy `.env.example` to `.env` in the repo root. **The same file** is read by:

- **Docker Compose**, which uses `POSTGRES_USER`, `POSTGRES_PASSWORD` and `POSTGRES_DB` to
  create the database on first start;
- **the API** ([apps/api/src/config/load-dotenv.ts](../apps/api/src/config/load-dotenv.ts)),
  which uses `DATABASE_URL`, the secrets and the settings;
- **the Prisma CLI** ([apps/api/prisma.config.ts](../apps/api/prisma.config.ts)) and the
  **seed** and **test** scripts.

Variables you set in your shell win over the file. `.env` is git-ignored: check with
`git check-ignore -v .env`.

> ⚠️ **The lesson from setting this up:** Postgres reads `POSTGRES_PASSWORD` **only the very
> first time** it starts with an empty volume. It saves the password *inside the data volume*.
> If you start the container before filling in `.env`, the database keeps the placeholder
> password, and editing `.env` afterwards changes nothing. Fix: on an **empty** database,
> `docker compose -f docker-compose.dev.yml down -v` (the `-v` deletes the volume) and `up -d`
> again. On a database with data, change the password inside Postgres instead
> (`ALTER USER securegate PASSWORD '...'`).

The API validates every variable when it starts
([apps/api/src/config/env.ts](../apps/api/src/config/env.ts)). For example, if a secret
still has its placeholder value, you'll see:

```text
SecureGate API: invalid environment configuration. Fix these in .env (repo root) or your shell:
  - JWT_ACCESS_SECRET: JWT_ACCESS_SECRET still has the placeholder value from .env.example
```

## 3. Daily commands

All of these run in **[Windows PowerShell]** in `C:\SecureGate`.

| What | Command |
|---|---|
| Start the database | `pnpm db:up` (= `docker compose -f docker-compose.dev.yml up -d`) |
| Is it healthy? | `docker compose -f docker-compose.dev.yml ps` → `(healthy)` |
| Its logs | `docker compose -f docker-compose.dev.yml logs -f postgres` (Ctrl+C to stop following) |
| Stop it (keeps data) | `pnpm db:down` (= `... stop`) |
| Apply migrations (fresh clone, after `git pull`) | `pnpm --filter @securegate/api db:deploy` |
| Migration status | `pnpm --filter @securegate/api db:status` |
| Load demo data | `pnpm --filter @securegate/api db:seed` |
| Browse data in a GUI | `pnpm --filter @securegate/api db:studio` (opens Prisma Studio in the browser) |
| SQL shell | `docker compose -f docker-compose.dev.yml exec postgres psql -U securegate -d securegate` |

**Setting up from scratch** (new PC, or after deleting the volume):
```powershell
pnpm install                                   # also builds packages/shared and generates the Prisma client
pnpm db:up                                     # wait for (healthy)
pnpm --filter @securegate/api db:deploy        # create all tables
pnpm --filter @securegate/api db:seed          # fictional demo data
```

## 4. The schema and the migrations

**[apps/api/prisma/schema.prisma](../apps/api/prisma/schema.prisma)** describes 14 tables.
A small piece of it:

```prisma
model Unit {
  id         String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  propertyId String   @map("property_id") @db.Uuid
  label      String
  ...
  property  Property @relation(fields: [propertyId], references: [id], onDelete: Restrict)

  @@unique([propertyId, label])   // "A-12-03" can exist once per building
  @@map("units")                  // the table is called "units" in PostgreSQL
}
```

TypeScript sees `unit.propertyId`, and PostgreSQL stores `units.property_id`. `@map` and
`@@map` translate between the two naming styles.

**The migrations** in [apps/api/prisma/migrations/](../apps/api/prisma/migrations/):

| Folder | Written by | Contains |
|---|---|---|
| `20261207161847_init` | Prisma, generated from the schema | 13 enum types, 14 tables (including the join table and the history tables), indexes, foreign keys, and two **partial unique indexes** |
| `20261207161903_check_constraints` | Hand-written SQL | 7 CHECK constraints that Prisma's schema language cannot express |

Two kinds of rules live **in the database itself**, so no bug in the API can break them:

- **Partial unique indexes**, for example "a visitor can be `CHECKED_IN` at a property only
  once at a time":
  ```sql
  CREATE UNIQUE INDEX "visits_one_checked_in_per_visitor_property"
    ON "visits"("visitor_id", "property_id") WHERE (status = 'CHECKED_IN');
  ```
  "Partial" means the rule only covers the rows that match the `WHERE`. Prisma 7 can now
  describe these in the schema with the `partialIndexes` preview feature:
  `@@unique([visitorId, propertyId], where: raw("status = 'CHECKED_IN'"))`.
- **CHECK constraints**, for example "a pass must end after it starts":
  `CHECK ("valid_until" > "valid_from")`. Prisma ignores CHECK constraints when it compares
  schema and database. We confirmed that `prisma migrate diff` reports
  *"This is an empty migration"* after adding them.

### The change workflow (what you do in T-09)

```text
edit schema.prisma ─► pnpm --filter @securegate/api exec prisma migrate dev --name <what_changed>
                        │  1. diffs schema vs. migration history
                        │  2. writes prisma/migrations/<timestamp>_<name>/migration.sql
                        │  3. applies it to the dev database, records it in _prisma_migrations
                      ► pnpm --filter @securegate/api db:generate      (Prisma 7: NOT automatic any more)
                      ► commit schema.prisma + the new migration folder together
```

- `migrate dev` is for **development**. It can propose resetting the database when
  something doesn't add up.
- `migrate deploy` only applies pending migrations and never resets anything. Production and
  the test runner use it.
- To write SQL by hand, as we did for the CHECK constraints: `migrate dev --create-only
  --name x` creates the file without applying it. Edit it, then run `migrate dev`.
- **A migration that has run anywhere is never edited or deleted.** Mistakes are fixed with a
  *new* migration. Prisma stores a checksum of each applied file and refuses to continue if
  one changes.

## 5. Seed data

[apps/api/prisma/seed.ts](../apps/api/prisma/seed.ts), run with
`pnpm --filter @securegate/api db:seed`. Every person, phone number and address in it is
fictional. Phones use the reserved `555-01xx` range, and emails use the reserved `.test`
domain.

| Role | Email | Works at / lives in |
|---|---|---|
| ADMIN | `admin@securegate.test` | all properties |
| GUARD | `daniel.tan@securegate.test` | Harbourview Tower (HBT) |
| GUARD | `priya.nair@securegate.test` | Northbridge Plaza (NBP) |
| GUARD | `hafiz.ismail@securegate.test` | both |
| RESIDENT | `sarah.lim@securegate.test` | HBT, Tower A-12-03 |
| RESIDENT | `kumar.raj@securegate.test` | HBT, Tower B-03-11 |
| RESIDENT | `emily.wong@securegate.test` | NBP, Level 7 |
| RESIDENT | `jason.lee@securegate.test` | NBP, Level 12 |

**Password for every seeded account: `SecureGate-dev-2026`.** This is for development only;
the seed refuses to run when `NODE_ENV=production`.

It also creates 14 days of history: 30 visitors, about 95 visits in every status, passes,
granted and denied access events, gate events (including a simulated fault), 2 visitor
restrictions and 4 incidents. The history powers the dashboards in Phases 3 and 5.

**Running it twice is safe.** Places and users are *upserted* (an upsert means "update if it
exists, insert if not") by their code or email. Existing users keep their current password.
The history is only generated when the `visits` table is empty, so the second run prints
`history: skipped (95 visits already exist)`.

## 6. The test database

`pnpm --filter @securegate/api test` uses **`securegate_test`**, never your dev data:

1. [test/global-setup.ts](../apps/api/test/global-setup.ts) creates the database if it is
   missing, then runs `prisma migrate deploy` against it.
2. Each test file empties every table (`TRUNCATE ... CASCADE`) and creates exactly the
   fictional data it needs.
3. A safety check refuses to run unless the database name ends in `_test`.

The tests run against a **real** PostgreSQL rather than a mock, because some of our most
important rules (unique emails, partial indexes, CHECK constraints, conditional updates)
live in the database. A mock would happily accept data the real database refuses.

## 7. Hands-on tasks

### T-08: Start PostgreSQL with Docker Compose

1. Make sure `.env` exists and has real values (§2).
2. **[Windows PowerShell]** `pnpm db:up`, then `docker compose -f docker-compose.dev.yml ps`
   until you see `(healthy)` and `127.0.0.1:5433->5432/tcp`.
3. Look at what Docker created:
   ```powershell
   docker volume ls                     # securegate-dev_pgdata
   docker volume inspect securegate-dev_pgdata
   docker compose -f docker-compose.dev.yml logs postgres | Select-Object -Last 5
   ```
   The log ends with `database system is ready to accept connections`.
4. Prove the data survives: `pnpm db:down`, `pnpm db:up`, then
   `pnpm --filter @securegate/api db:status` → `Database schema is up to date!`

**Explain in your own words:** what does `127.0.0.1:5433:5432` mean, and why `127.0.0.1`?

### T-09: Create and apply a migration yourself

You'll add a column on a **throw-away git branch**, look at what Prisma produced, then throw
it away cleanly. Along the way you'll see *drift* and `migrate reset`.

**Before you start:** commit the Phase 2 work first. `git status` must say
`nothing to commit, working tree clean`, because step 7 commits *everything* on the
exercise branch.

1. **[Windows PowerShell]**
   ```powershell
   git switch -c exercise/t09-migration
   ```
2. In [schema.prisma](../apps/api/prisma/schema.prisma), add a line to `model Property`
   below `timezone`:
   ```prisma
     deskPhone String?      @map("desk_phone")
   ```
3. Create and apply the migration:
   ```powershell
   pnpm --filter @securegate/api exec prisma migrate dev --name add_property_desk_phone
   ```
   **What you'll see:** `Applying migration ..._add_property_desk_phone`, then
   `Your database is now in sync with your schema.`
4. Open the new `migration.sql`. It is one line:
   `ALTER TABLE "properties" ADD COLUMN "desk_phone" TEXT;`
5. Regenerate the client: `pnpm --filter @securegate/api db:generate`. In any `.ts` file,
   type `prisma.property.findFirst()` and see that `deskPhone` now autocompletes.
6. Check it in the database (T-10 explains `psql`):
   ```powershell
   docker compose -f docker-compose.dev.yml exec postgres psql -U securegate -d securegate -c "\d properties"
   docker compose -f docker-compose.dev.yml exec postgres psql -U securegate -d securegate -c "SELECT migration_name, finished_at FROM _prisma_migrations ORDER BY started_at;"
   ```
7. Throw it away:
   ```powershell
   git add -A; git commit -m "exercise: add desk_phone"   # keep the branch's files with the branch
   git switch main                                          # the migration folder disappears
   pnpm --filter @securegate/api db:status
   ```
   **What you'll see:** Prisma reports that the database has a migration that doesn't exist
   in `prisma/migrations`. This is **drift**: the database and the code disagree.
8. Rebuild the dev database from `main`'s migrations. **This deletes all dev data**, which is
   fine here because the seed recreates it:
   ```powershell
   pnpm --filter @securegate/api exec prisma migrate reset
   pnpm --filter @securegate/api db:generate
   pnpm --filter @securegate/api db:seed
   git branch -D exercise/t09-migration
   ```
   `migrate reset` asks for confirmation. Read the prompt before answering **y**. In Prisma 7
   it no longer seeds automatically, which is why `db:seed` comes after it.

**Explain in your own words:** why must a migration that ran in production never be edited?
How would you undo a column in production?

### T-10: Inspect the database with `psql`

`psql` is PostgreSQL's command-line client. It is already inside the container, so you
don't need to install anything:

```powershell
docker compose -f docker-compose.dev.yml exec postgres psql -U securegate -d securegate
```

**What you'll see:** the prompt `securegate=#`. Commands that start with `\` are psql's own
commands. Everything else is SQL and must end with `;`.

```sql
\dt                                   -- list tables (15, including _prisma_migrations)
\d visits                             -- columns, indexes, CHECK constraints, foreign keys
SELECT status, count(*) FROM visits GROUP BY status ORDER BY status;
SELECT email, role, left(password_hash, 30) FROM users ORDER BY role;   -- Argon2id hashes, never passwords
SELECT action, created_at FROM audit_logs ORDER BY id DESC LIMIT 10;
\q                                    -- quit
```

Now watch the database refuse bad data:

```sql
UPDATE visitor_passes SET valid_until = valid_from - interval '1 hour'
WHERE id = (SELECT id FROM visitor_passes LIMIT 1);
```
```text
ERROR:  new row for relation "visitor_passes" violates check constraint "visitor_passes_valid_window"
```

That rule held even though you bypassed the API completely.

**Explain in your own words:** in `\d visits`, find `visits_one_checked_in_per_visitor_property`.
What does its `WHERE` clause do, and which real-world mistake does it prevent?

## 8. Common errors and troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `password authentication failed for user "securegate"` | The password in `DATABASE_URL` doesn't match the one stored in the volume (see the warning in §2) | Empty DB: `down -v` + `up -d`. Otherwise `ALTER USER` inside psql. |
| `Can't reach database server at 127.0.0.1:5433` / `ECONNREFUSED` | Container not running, or not healthy yet | `pnpm db:up`, then wait for `(healthy)` |
| You connect but see the wrong data, or a password error, on port **5432** | That's the native Windows PostgreSQL 17 service, not Docker | Use port **5433** |
| `Ports are not available: ... 5433` | Something else is using 5433 | Change the left side of the port mapping and the URLs in `.env` |
| `Set POSTGRES_PASSWORD in .env` from Compose | `.env` missing or the line is empty | Create it from `.env.example` |
| `The table "public.x" does not exist` | Migrations not applied to this database | `pnpm --filter @securegate/api db:deploy` |
| TypeScript says a new field doesn't exist after a migration | Prisma 7 doesn't regenerate automatically | `pnpm --filter @securegate/api db:generate` |
| `Refusing to run tests against database "securegate"` | `TEST_DATABASE_URL` points at the dev DB | Its database name must end in `_test` |

## 9. What happens internally

- **Docker first start.** The image's entrypoint sees an empty data directory, runs
  `initdb`, creates `POSTGRES_USER` with `POSTGRES_PASSWORD` and the `POSTGRES_DB` database,
  then starts the server. On later starts the directory is not empty, so it skips all of that
  and just starts.
- **Health check.** Every 5 seconds Docker runs `pg_isready -U securegate -d securegate`
  *inside* the container. Three outcomes: starting → healthy → unhealthy. In Phase 7 the API
  container will wait for `healthy` before starting.
- **`_prisma_migrations`.** One row per applied migration: name, checksum, and start and
  finish time. `migrate deploy` runs every folder in `prisma/migrations/` that has no row yet,
  in name (timestamp) order, each inside a transaction.
- **Prisma 7 runtime.** The generated client lives in `apps/api/src/generated/prisma/`
  (git-ignored; `pnpm install` regenerates it). It talks to PostgreSQL through a *driver
  adapter*, `@prisma/adapter-pg`, which uses the standard `pg` library with a pool of 10
  connections and a 5-second connect timeout
  ([apps/api/src/lib/prisma.ts](../apps/api/src/lib/prisma.ts)).
- **`omit: { user: { passwordHash: true } }`.** This is a global setting on our Prisma client.
  The hash is never loaded unless a query explicitly asks for it, and only the auth service
  does that. A forgotten `select` therefore can't leak hashes into an API response.

## 10. Questions you should be able to answer

1. Why does changing `POSTGRES_PASSWORD` in `.env` not change an existing database's password?
2. What is the difference between `prisma migrate dev`, `migrate deploy` and `migrate reset`?
   Which one may run in production?
3. Why are CHECK constraints and partial unique indexes in the database rather than only in
   API code?
4. What is drift, and how did you create it in T-09?
5. Why do the automated tests use a real PostgreSQL instead of mocking Prisma?
6. What would `docker compose -f docker-compose.dev.yml down -v` do to your data, and when
   is it the right command?
