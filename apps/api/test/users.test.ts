/**
 * User management rules (ADMIN).
 */
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { createWorld, resetDatabase, type World } from './helpers/db.js';
import { login, type Session } from './helpers/http.js';

const app = createApp();
let world: World;
let admin: Session;

beforeEach(async () => {
  await resetDatabase();
  world = await createWorld();
  admin = await login(app, 'admin@securegate.test');
});

describe('POST /users', () => {
  it('creates a guard with property assignments and never returns the password hash', async () => {
    const res = await request(app)
      .post('/api/v1/users')
      .set(admin.auth)
      .send({
        email: 'New.Guard@SecureGate.test',
        password: 'a-long-initial-password',
        fullName: 'New Guard',
        role: 'GUARD',
        propertyIds: [world.propertyA.id, world.propertyB.id],
      });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ email: 'new.guard@securegate.test', role: 'GUARD', isActive: true });
    expect(res.body.data.propertyIds.sort()).toEqual([world.propertyA.id, world.propertyB.id].sort());
    expect(JSON.stringify(res.body)).not.toMatch(/password/i);

    // The new user can log in with the initial password
    await expect(login(app, 'new.guard@securegate.test', 'a-long-initial-password')).resolves.toBeDefined();
    const audit = await prisma.auditLog.findFirst({ where: { action: 'user.create' } });
    expect(audit?.entityId).toBe(res.body.data.id);
  });

  it('409 EMAIL_TAKEN for a duplicate email (case-insensitive)', async () => {
    const res = await request(app)
      .post('/api/v1/users')
      .set(admin.auth)
      .send({ email: 'GUARD.A@securegate.test', password: 'a-long-initial-password', fullName: 'Dup', role: 'GUARD' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('422 when the resident unit does not exist', async () => {
    const res = await request(app)
      .post('/api/v1/users')
      .set(admin.auth)
      .send({ email: 'r@securegate.test', password: 'a-long-initial-password', fullName: 'R', role: 'RESIDENT', unitId: crypto.randomUUID() });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('BUSINESS_RULE_VIOLATION');
  });
});

describe('GET /users', () => {
  it('filters by role and property, paginates, and sorts', async () => {
    const guards = await request(app).get('/api/v1/users?role=GUARD&sort=email:asc').set(admin.auth);
    expect(guards.body.data.map((u: { email: string }) => u.email)).toEqual([
      'guard.a@securegate.test',
      'guard.b@securegate.test',
    ]);

    const atA = await request(app).get(`/api/v1/users?propertyId=${world.propertyA.id}&sort=email:asc`).set(admin.auth);
    expect(atA.body.data.map((u: { email: string }) => u.email)).toEqual([
      'guard.a@securegate.test',
      'resident.a@securegate.test',
    ]);

    const page2 = await request(app).get('/api/v1/users?pageSize=2&page=2&sort=email:asc').set(admin.auth);
    expect(page2.body.meta).toEqual({ page: 2, pageSize: 2, total: 5, totalPages: 3 });
    expect(page2.body.data).toHaveLength(2);

    const search = await request(app).get('/api/v1/users?search=RESIDENT.B').set(admin.auth);
    expect(search.body.data.map((u: { email: string }) => u.email)).toEqual(['resident.b@securegate.test']);
  });
});

describe('PATCH /users/:id', () => {
  it('deactivating a user ends their sessions', async () => {
    const guard = await login(app, 'guard.a@securegate.test');
    const res = await request(app).patch(`/api/v1/users/${world.guardA.id}`).set(admin.auth).send({ isActive: false });
    expect(res.status).toBe(200);
    expect(res.body.data.isActive).toBe(false);

    expect((await request(app).get('/api/v1/auth/me').set(guard.auth)).status).toBe(401);
    expect((await request(app).post('/api/v1/auth/refresh').send({ refreshToken: guard.refreshToken })).status).toBe(401);
    expect(await prisma.auditLog.findFirst({ where: { action: 'user.deactivate' } })).not.toBeNull();
  });

  it('an admin cannot deactivate or demote themselves', async () => {
    for (const body of [{ isActive: false }, { role: 'GUARD' }]) {
      const res = await request(app).patch(`/api/v1/users/${world.admin.id}`).set(admin.auth).send(body);
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('SELF_MODIFICATION_NOT_ALLOWED');
    }
  });

  it('turning a guard into a resident requires a unit and removes property assignments', async () => {
    const noUnit = await request(app).patch(`/api/v1/users/${world.guardA.id}`).set(admin.auth).send({ role: 'RESIDENT' });
    expect(noUnit.status).toBe(422);

    const ok = await request(app)
      .patch(`/api/v1/users/${world.guardA.id}`)
      .set(admin.auth)
      .send({ role: 'RESIDENT', unitId: world.unitB.id });
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ role: 'RESIDENT', unitId: world.unitB.id, propertyIds: [] });
  });

  it('a non-resident cannot be given a unit', async () => {
    const res = await request(app).patch(`/api/v1/users/${world.guardA.id}`).set(admin.auth).send({ unitId: world.unitA.id });
    expect(res.status).toBe(422);
  });

  it('404 for an unknown user', async () => {
    const res = await request(app).patch(`/api/v1/users/${crypto.randomUUID()}`).set(admin.auth).send({ fullName: 'X' });
    expect(res.status).toBe(404);
  });
});

describe('PUT /users/:id/property-assignments', () => {
  it('replaces the list', async () => {
    const res = await request(app)
      .put(`/api/v1/users/${world.guardA.id}/property-assignments`)
      .set(admin.auth)
      .send({ propertyIds: [world.propertyB.id] });
    expect(res.status).toBe(200);
    expect(res.body.data.propertyIds).toEqual([world.propertyB.id]);
  });

  it('422 for a non-guard and for unknown properties', async () => {
    const resident = await request(app)
      .put(`/api/v1/users/${world.residentA.id}/property-assignments`)
      .set(admin.auth)
      .send({ propertyIds: [world.propertyA.id] });
    expect(resident.status).toBe(422);

    const unknown = await request(app)
      .put(`/api/v1/users/${world.guardA.id}/property-assignments`)
      .set(admin.auth)
      .send({ propertyIds: [crypto.randomUUID()] });
    expect(unknown.status).toBe(422);
  });
});
