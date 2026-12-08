/**
 * Prisma 7 CLI configuration (migrate, generate, seed, studio).
 *
 * Prisma 7 no longer reads `.env` by itself, and the database URL lives here instead of in
 * schema.prisma. We load the repo-root `.env` explicitly. Variables already set in the shell
 * win, which is how the test runner points the CLI at the test database.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadDotenv } from 'dotenv';
import { defineConfig } from 'prisma/config';

const here = path.dirname(fileURLToPath(import.meta.url));
loadDotenv({ path: path.resolve(here, '../../.env'), quiet: true });

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // Not env('DATABASE_URL'): that throws even for `prisma generate`, which needs no
    // database (and runs on `pnpm install`). Commands that DO need the database fail with a
    // connection error instead, which `pnpm db:status` makes easy to diagnose.
    url: process.env.DATABASE_URL ?? '',
  },
});
