/**
 * Runs ONCE before all tests (in the main Vitest process):
 * 1. create the test database if it does not exist yet;
 * 2. apply all migrations to it with `prisma migrate deploy` (the same command production uses).
 */
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { resolveTestDatabaseUrl } from './test-database-url.js';

const apiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function ensureDatabaseExists(testUrl: string): Promise<void> {
  const target = new URL(testUrl);
  const dbName = target.pathname.replace(/^\//, '');
  // Connect to the built-in "postgres" maintenance database to create ours.
  const admin = new URL(testUrl);
  admin.pathname = '/postgres';
  const client = new pg.Client({ connectionString: admin.toString(), connectionTimeoutMillis: 5_000 });
  try {
    await client.connect();
  } catch (err) {
    throw new Error(
      `Cannot connect to PostgreSQL at ${target.host}. Is the dev database running?\n` +
        `  [Windows PowerShell] docker compose -f docker-compose.dev.yml up -d\n` +
        `Original error: ${(err as Error).message}`,
      { cause: err },
    );
  }
  try {
    const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
    if (!rowCount) {
      // Identifiers cannot be parameters; dbName was validated to end in _test and is quoted.
      await client.query(`CREATE DATABASE "${dbName.replaceAll('"', '')}"`);
      console.log(`[test setup] created database ${dbName}`);
    }
  } finally {
    await client.end();
  }
}

export default async function setup(): Promise<void> {
  const testUrl = resolveTestDatabaseUrl();
  await ensureDatabaseExists(testUrl);
  execSync('pnpm exec prisma migrate deploy', {
    cwd: apiDir,
    env: { ...process.env, DATABASE_URL: testUrl },
    stdio: 'pipe',
  });
}
