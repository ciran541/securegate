import { describe, expect, it } from 'vitest';
import { parseEnv } from './env.js';

const valid = {
  DATABASE_URL: 'postgresql://u:p@127.0.0.1:5433/db',
  JWT_ACCESS_SECRET: 'a'.repeat(40),
  PASS_SIGNING_SECRET: 'b'.repeat(40),
};

describe('parseEnv', () => {
  it('applies defaults to a minimal valid environment', () => {
    const result = parseEnv(valid);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.env.API_PORT).toBe(4000);
    expect(result.env.JWT_ACCESS_TTL).toBe(900); // "15m" in seconds
    expect(result.env.CORS_ORIGINS).toEqual([]);
    expect(result.env.COOKIE_SECURE).toBe(false);
  });

  it('lists every problem without printing secret values', () => {
    const result = parseEnv({ JWT_ACCESS_SECRET: 'replace-with-output-of-openssl-rand-base64-48', API_PORT: 'abc' });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    const text = result.problems.join('\n');
    expect(text).toMatch(/DATABASE_URL/);
    expect(text).toMatch(/JWT_ACCESS_SECRET: JWT_ACCESS_SECRET still has the placeholder/);
    expect(text).toMatch(/PASS_SIGNING_SECRET/);
    expect(text).toMatch(/API_PORT/);
    expect(text).not.toContain('replace-with-output');
  });

  it('refuses the same secret for JWT and QR signing', () => {
    const result = parseEnv({ ...valid, PASS_SIGNING_SECRET: valid.JWT_ACCESS_SECRET });
    expect(result.ok).toBe(false);
  });

  it('requires COOKIE_SECURE=true in production', () => {
    expect(parseEnv({ ...valid, NODE_ENV: 'production' }).ok).toBe(false);
    expect(parseEnv({ ...valid, NODE_ENV: 'production', COOKIE_SECURE: 'true' }).ok).toBe(true);
  });

  it('parses CORS_ORIGINS as a list and treats empty values as unset', () => {
    const result = parseEnv({ ...valid, CORS_ORIGINS: 'http://localhost:3000, https://gate.example.com', API_PORT: '' });
    expect(result.ok && result.env.CORS_ORIGINS).toEqual(['http://localhost:3000', 'https://gate.example.com']);
    expect(result.ok && result.env.API_PORT).toBe(4000);
  });
});
