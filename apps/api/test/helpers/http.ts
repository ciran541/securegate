/**
 * HTTP helpers: Supertest sends requests straight into the Express app in memory (no port).
 */
import request from 'supertest';
import type { Express } from 'express';
import { TEST_PASSWORD } from './db.js';

export interface Session {
  accessToken: string;
  refreshToken: string;
  auth: { Authorization: string };
}

/** Logs in as a mobile client so the refresh token comes back in the body. */
export async function login(app: Express, email: string, password = TEST_PASSWORD): Promise<Session> {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password, client: 'mobile' });
  if (res.status !== 200) throw new Error(`login(${email}) failed: ${res.status} ${JSON.stringify(res.body)}`);
  return {
    accessToken: res.body.data.accessToken,
    refreshToken: res.body.data.refreshToken,
    auth: { Authorization: `Bearer ${res.body.data.accessToken}` },
  };
}

/** Extracts one cookie (name=value plus attributes) from a response's Set-Cookie headers. */
export function getSetCookie(res: request.Response, name: string): string | undefined {
  const raw = res.headers['set-cookie'] as unknown;
  const list = Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  return list.find((c) => c.startsWith(`${name}=`));
}
