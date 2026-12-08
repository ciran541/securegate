/**
 * Loads the repo-root `.env` into process.env (development convenience).
 *
 * Imported FIRST by src/server.ts so the values exist before env.ts validates them.
 * - Variables already set in the environment win (dotenv never overrides them).
 * - If the file does not exist (Docker, CI, the VPS), nothing happens: those environments
 *   pass real environment variables instead.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';

// This file lives in src/config/ (or dist/config/ after a build): four levels below the repo root.
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

config({ path: path.join(repoRoot, '.env'), quiet: true });
