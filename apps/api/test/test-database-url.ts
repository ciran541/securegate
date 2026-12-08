/**
 * Finds the test database URL and refuses anything that does not look like a test database.
 * The tests TRUNCATE every table, so pointing them at the dev database would wipe it.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

export function resolveTestDatabaseUrl(): string {
  config({ path: path.join(repoRoot, '.env'), quiet: true });
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error('TEST_DATABASE_URL is not set. Add it to the .env file in the repo root (see .env.example).');
  }
  const dbName = new URL(url).pathname.replace(/^\//, '');
  if (!dbName.endsWith('_test')) {
    throw new Error(
      `Refusing to run tests against database "${dbName}": the tests delete all data, so the name must end in _test.`,
    );
  }
  return url;
}
