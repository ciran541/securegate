/**
 * Property scope: a guard sees only assigned properties, a resident only their own.
 * Anything outside the scope answers 404, exactly like a record that does not exist,
 * so callers cannot even confirm it exists.
 */
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createUnit, createWorld, resetDatabase, type World } from './helpers/db.js';
import { login, type Session } from './helpers/http.js';

const app = createApp();
let world: World;
let admin: Session;
let guardA: Session;
let residentA: Session;

beforeAll(async () => {
  await resetDatabase();
  world = await createWorld();
  await createUnit(world.propertyA.id, 'A-02-02'); // a neighbour's unit
  admin = await login(app, 'admin@securegate.test');
  guardA = await login(app, 'guard.a@securegate.test');
  residentA = await login(app, 'resident.a@securegate.test');
});

describe('properties', () => {
  it('admin lists every property', async () => {
    const res = await request(app).get('/api/v1/properties').set(admin.auth);
    expect(res.body.data.map((p: { code: string }) => p.code)).toEqual(['ALPHA', 'BRAVO']);
    expect(res.body.meta).toEqual({ page: 1, pageSize: 20, total: 2, totalPages: 1 });
  });

  it('guard lists only assigned properties; resident only their own', async () => {
    for (const session of [guardA, residentA]) {
      const res = await request(app).get('/api/v1/properties').set(session.auth);
      expect(res.status).toBe(200);
      expect(res.body.data.map((p: { code: string }) => p.code)).toEqual(['ALPHA']);
      expect(res.body.meta.total).toBe(1);
    }
  });

  it('out-of-scope property → 404 (same as a random id)', async () => {
    for (const session of [guardA, residentA]) {
      const outOfScope = await request(app).get(`/api/v1/properties/${world.propertyB.id}`).set(session.auth);
      const missing = await request(app).get(`/api/v1/properties/${crypto.randomUUID()}`).set(session.auth);
      expect(outOfScope.status).toBe(404);
      expect(missing.status).toBe(404);
      expect(outOfScope.body.error.message).toBe(missing.body.error.message);
    }
  });
});

describe('units', () => {
  it('guard sees all units of an assigned property', async () => {
    const res = await request(app).get(`/api/v1/properties/${world.propertyA.id}/units`).set(guardA.auth);
    expect(res.body.data.map((u: { label: string }) => u.label)).toEqual(['A-01-01', 'A-02-02']);
  });

  it("resident sees only their own unit, not their neighbours'", async () => {
    const res = await request(app).get(`/api/v1/properties/${world.propertyA.id}/units`).set(residentA.auth);
    expect(res.status).toBe(200);
    expect(res.body.data.map((u: { label: string }) => u.label)).toEqual(['A-01-01']);
  });

  it("units of another property → 404", async () => {
    for (const session of [guardA, residentA]) {
      const res = await request(app).get(`/api/v1/properties/${world.propertyB.id}/units`).set(session.auth);
      expect(res.status).toBe(404);
    }
  });
});

describe('checkpoints', () => {
  it('guard can read checkpoints at an assigned property', async () => {
    const list = await request(app).get(`/api/v1/properties/${world.propertyA.id}/checkpoints`).set(guardA.auth);
    expect(list.body.data.map((c: { name: string }) => c.name)).toEqual(['Alpha Main Gate']);
    const one = await request(app).get(`/api/v1/checkpoints/${world.checkpointA.id}`).set(guardA.auth);
    expect(one.status).toBe(200);
  });

  it('guard gets 404 for checkpoints at another property', async () => {
    const list = await request(app).get(`/api/v1/properties/${world.propertyB.id}/checkpoints`).set(guardA.auth);
    expect(list.status).toBe(404);
    const one = await request(app).get(`/api/v1/checkpoints/${world.checkpointB.id}`).set(guardA.auth);
    expect(one.status).toBe(404);
  });

  it('scope follows assignment changes immediately (no re-login needed)', async () => {
    await request(app)
      .put(`/api/v1/users/${world.guardA.id}/property-assignments`)
      .set(admin.auth)
      .send({ propertyIds: [world.propertyA.id, world.propertyB.id] })
      .expect(200);
    const res = await request(app).get(`/api/v1/checkpoints/${world.checkpointB.id}`).set(guardA.auth);
    expect(res.status).toBe(200);
  });
});
