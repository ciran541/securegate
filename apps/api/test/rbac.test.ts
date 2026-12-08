/**
 * The permission matrix from docs/00-project-overview.md §2.1, checked endpoint by endpoint.
 *
 * For every endpoint and every role we only assert the ROLE decision:
 *   allowed role     → anything except 401/403 (it may still be 400/404/409 for other reasons)
 *   not-allowed role → 403 FORBIDDEN
 *   no token         → 401 UNAUTHENTICATED
 * Data scope (which records a guard may see) is tested separately in scope.test.ts.
 */
import request from 'supertest';
import type { Role } from '@securegate/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createWorld, resetDatabase, type World } from './helpers/db.js';
import { login, type Session } from './helpers/http.js';

const app = createApp();
let world: World;
const sessions = {} as Record<Role, Session>;

beforeAll(async () => {
  await resetDatabase();
  world = await createWorld();
  sessions.ADMIN = await login(app, 'admin@securegate.test');
  sessions.GUARD = await login(app, 'guard.a@securegate.test');
  sessions.RESIDENT = await login(app, 'resident.a@securegate.test');
});

type Method = 'get' | 'post' | 'patch' | 'put';
interface Case {
  method: Method;
  path: (w: World) => string;
  allowed: Role[];
  body?: object;
}

const ALL: Role[] = ['ADMIN', 'GUARD', 'RESIDENT'];

// Bodies are intentionally minimal/invalid where possible: a 400 still proves the role was let through.
const MATRIX: Case[] = [
  { method: 'get', path: () => '/api/v1/auth/me', allowed: ALL },
  { method: 'get', path: () => '/api/v1/users', allowed: ['ADMIN'] },
  { method: 'post', path: () => '/api/v1/users', allowed: ['ADMIN'], body: {} },
  { method: 'get', path: (w) => `/api/v1/users/${w.guardA.id}`, allowed: ['ADMIN'] },
  { method: 'patch', path: (w) => `/api/v1/users/${w.guardA.id}`, allowed: ['ADMIN'], body: {} },
  { method: 'put', path: (w) => `/api/v1/users/${w.guardA.id}/property-assignments`, allowed: ['ADMIN'], body: {} },
  { method: 'get', path: () => '/api/v1/properties', allowed: ALL },
  { method: 'post', path: () => '/api/v1/properties', allowed: ['ADMIN'], body: {} },
  { method: 'get', path: (w) => `/api/v1/properties/${w.propertyA.id}`, allowed: ALL },
  { method: 'patch', path: (w) => `/api/v1/properties/${w.propertyA.id}`, allowed: ['ADMIN'], body: {} },
  { method: 'get', path: (w) => `/api/v1/properties/${w.propertyA.id}/units`, allowed: ALL },
  { method: 'post', path: (w) => `/api/v1/properties/${w.propertyA.id}/units`, allowed: ['ADMIN'], body: {} },
  { method: 'patch', path: (w) => `/api/v1/units/${w.unitA.id}`, allowed: ['ADMIN'], body: {} },
  { method: 'get', path: (w) => `/api/v1/properties/${w.propertyA.id}/checkpoints`, allowed: ['ADMIN', 'GUARD'] },
  { method: 'post', path: (w) => `/api/v1/properties/${w.propertyA.id}/checkpoints`, allowed: ['ADMIN'], body: {} },
  { method: 'get', path: (w) => `/api/v1/checkpoints/${w.checkpointA.id}`, allowed: ['ADMIN', 'GUARD'] },
  { method: 'patch', path: (w) => `/api/v1/checkpoints/${w.checkpointA.id}`, allowed: ['ADMIN'], body: {} },
  { method: 'get', path: () => '/api/v1/visitors', allowed: ['ADMIN', 'GUARD'] },
  { method: 'post', path: () => '/api/v1/visitors', allowed: ['ADMIN', 'GUARD'], body: {} },
  { method: 'get', path: () => `/api/v1/visitors/${crypto.randomUUID()}`, allowed: ['ADMIN', 'GUARD'] },
  { method: 'get', path: () => '/api/v1/visits', allowed: ALL },
  { method: 'get', path: () => '/api/v1/visits/active', allowed: ['ADMIN', 'GUARD'] },
  { method: 'post', path: () => '/api/v1/visits', allowed: ALL, body: {} },
  { method: 'get', path: () => `/api/v1/visits/${crypto.randomUUID()}`, allowed: ALL },
  { method: 'post', path: () => `/api/v1/visits/${crypto.randomUUID()}/cancel`, allowed: ALL, body: {} },
];

describe.each(MATRIX)('$method $allowed', (c) => {
  it.each(ALL)(`%s`, async (role) => {
    const url = c.path(world);
    const req = request(app)[c.method](url).set(sessions[role].auth);
    const res = c.body ? await req.send(c.body) : await req;
    if (c.allowed.includes(role)) {
      expect([401, 403], `${role} ${c.method.toUpperCase()} ${url} → ${res.status}`).not.toContain(res.status);
    } else {
      expect(res.status, `${role} ${c.method.toUpperCase()} ${url}`).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    }
  });

  it('no token → 401', async () => {
    const res = await request(app)[c.method](c.path(world));
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });
});
