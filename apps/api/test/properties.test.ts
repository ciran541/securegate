/**
 * Properties, units and checkpoints (ADMIN writes).
 */
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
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

describe('properties', () => {
  it('create → read → update', async () => {
    const created = await request(app)
      .post('/api/v1/properties')
      .set(admin.auth)
      .send({ name: 'Cedar Court', code: 'cdc', type: 'RESIDENTIAL', address: '7 Example Lane', timezone: 'Asia/Kuala_Lumpur' });
    expect(created.status).toBe(201);
    const id: string = created.body.data.id;

    const updated = await request(app).patch(`/api/v1/properties/${id}`).set(admin.auth).send({ isActive: false });
    expect(updated.body.data).toMatchObject({ code: 'CDC', isActive: false });

    const inactive = await request(app).get('/api/v1/properties?isActive=false').set(admin.auth);
    expect(inactive.body.data.map((p: { code: string }) => p.code)).toEqual(['CDC']);
  });

  it('409 CONFLICT for a duplicate code', async () => {
    const res = await request(app)
      .post('/api/v1/properties')
      .set(admin.auth)
      .send({ name: 'Another Alpha', code: 'ALPHA', type: 'OFFICE', address: '1 Road', timezone: 'UTC' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });
});

describe('units', () => {
  it('creates a unit; duplicate label in the same property → 409, in another property → fine', async () => {
    const ok = await request(app).post(`/api/v1/properties/${world.propertyA.id}/units`).set(admin.auth).send({ label: 'A-09-09' });
    expect(ok.status).toBe(201);
    const dup = await request(app).post(`/api/v1/properties/${world.propertyA.id}/units`).set(admin.auth).send({ label: 'A-09-09' });
    expect(dup.status).toBe(409);
    const otherProperty = await request(app).post(`/api/v1/properties/${world.propertyB.id}/units`).set(admin.auth).send({ label: 'A-09-09' });
    expect(otherProperty.status).toBe(201);
  });

  it('404 when the property does not exist', async () => {
    const res = await request(app).post(`/api/v1/properties/${crypto.randomUUID()}/units`).set(admin.auth).send({ label: 'X' });
    expect(res.status).toBe(404);
  });
});

describe('checkpoints', () => {
  it('a lobby desk defaults to no gate; a main gate defaults to having one', async () => {
    const desk = await request(app)
      .post(`/api/v1/properties/${world.propertyA.id}/checkpoints`)
      .set(admin.auth)
      .send({ name: 'Lobby', type: 'LOBBY_DESK' });
    expect(desk.status).toBe(201);
    expect(desk.body.data).toMatchObject({ hasGate: false, gateState: 'CLOSED', gateVersion: 0 });

    const gate = await request(app)
      .post(`/api/v1/properties/${world.propertyA.id}/checkpoints`)
      .set(admin.auth)
      .send({ name: 'Side Gate', type: 'PEDESTRIAN_GATE' });
    expect(gate.body.data.hasGate).toBe(true);
  });

  it('update and duplicate name', async () => {
    const renamed = await request(app).patch(`/api/v1/checkpoints/${world.checkpointA.id}`).set(admin.auth).send({ name: 'North Gate' });
    expect(renamed.body.data.name).toBe('North Gate');
    await request(app).post(`/api/v1/properties/${world.propertyA.id}/checkpoints`).set(admin.auth).send({ name: 'South Gate', type: 'MAIN_GATE' }).expect(201);
    const dup = await request(app).patch(`/api/v1/checkpoints/${world.checkpointA.id}`).set(admin.auth).send({ name: 'South Gate' });
    expect(dup.status).toBe(409);
  });
});
