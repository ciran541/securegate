/**
 * Runs before each test file, BEFORE the app modules are imported, so src/config/env.ts
 * validates these values. Test-only secrets are fixed strings: they protect nothing real.
 */
import { resolveTestDatabaseUrl } from './test-database-url.js';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = resolveTestDatabaseUrl();
// Quiet by default; set TEST_LOG_LEVEL=debug to see request logs while debugging a test.
process.env.LOG_LEVEL = process.env.TEST_LOG_LEVEL ?? 'silent';
process.env.JWT_ACCESS_SECRET = 'test-only-jwt-secret-0123456789abcdefghijklmnopqrstuv';
process.env.PASS_SIGNING_SECRET = 'test-only-pass-secret-0123456789abcdefghijklmnopqrstu';
process.env.CORS_ORIGINS = 'http://localhost:3000';
process.env.COOKIE_SECURE = 'false';
// High limits so normal tests never hit them; the rate-limit test builds its own app.
process.env.RATE_LIMIT_LOGIN_PER_MINUTE = '10000';
process.env.RATE_LIMIT_REFRESH_PER_MINUTE = '10000';
process.env.RATE_LIMIT_GLOBAL_PER_MINUTE = '100000';
