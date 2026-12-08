/**
 * Input validation: every bad input becomes 400 VALIDATION_ERROR with field-level details,
 * and never reaches a controller or the database.
 */
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createWorld, resetDatabase, type World } from './helpers/db.js';
import { login, type Session } from './helpers/http.js';

const app = createApp();
let world: World;
let admin: Session;

beforeAll(async () => {
  await resetDatabase();
  world = await createWorld();
  admin = await login(app, 'admin@securegate.test');
});

const paths = (res: request.Response) => (res.body.error.details as { path: string }[]).map((d) => d.path).sort();

describe('validation errors', () => {
  it('body: reports every invalid field', async () => {
    const res = await request(app)
      .post('/api/v1/users')
      .set(admin.auth)
      .send({ email: 'not-an-email', password: 'short', fullName: '', role: 'SUPERUSER' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(paths(res)).toEqual(['email', 'fullName', 'password', 'role']);
  });

  it('cross-field rule: a resident needs a unit', async () => {
    const res = await request(app)
      .post('/api/v1/users')
      .set(admin.auth)
      .send({ email: 'new.resident@securegate.test', password: 'long-enough-pass', fullName: 'New Resident', role: 'RESIDENT' });
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([{ path: 'unitId', message: 'A resident must belong to a unit' }]);
  });

  it('params: an id that is not a UUID', async () => {
    const res = await request(app).get('/api/v1/users/123').set(admin.auth);
    expect(res.status).toBe(400);
    expect(paths(res)).toEqual(['params.id']);
  });

  it('query: pageSize over the maximum and a non-whitelisted sort field', async () => {
    const res = await request(app).get('/api/v1/users?pageSize=500&sort=passwordHash:asc').set(admin.auth);
    expect(res.status).toBe(400);
    expect(paths(res)).toEqual(['query.pageSize', 'query.sort']);
  });

  it('malformed JSON → 400 with the standard error shape', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": "oops"');
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: 'VALIDATION_ERROR', message: 'The request body is not valid JSON.' });
  });

  it('login: client must be web or mobile', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@securegate.test', password: 'x', client: 'desktop' });
    expect(res.status).toBe(400);
    expect(paths(res)).toEqual(['client']);
  });

  it('timezone must be a real IANA zone; property code is normalised', async () => {
    const bad = await request(app)
      .post('/api/v1/properties')
      .set(admin.auth)
      .send({ name: 'X', code: 'xy1', type: 'OFFICE', address: '1 Road', timezone: 'Mars/Base' });
    expect(bad.status).toBe(400);
    expect(paths(bad)).toEqual(['timezone']);

    const good = await request(app)
      .post('/api/v1/properties')
      .set(admin.auth)
      .send({ name: 'X', code: 'xy1', type: 'OFFICE', address: '1 Road', timezone: 'UTC' });
    expect(good.status).toBe(201);
    expect(good.body.data.code).toBe('XY1');
    expect(world.propertyA.code).toBe('ALPHA');
  });
});
