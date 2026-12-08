/**
 * Visitors and visits: pre-registration, scope, edits and cancellation.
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
let guardA: Session;
let residentA: Session;
let residentB: Session;

const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
const guest = { fullName: 'Ali Hassan', phone: '+1-303-555-0110', company: 'Swift Couriers (fictional)' };

beforeEach(async () => {
  await resetDatabase();
  world = await createWorld();
  admin = await login(app, 'admin@securegate.test');
  guardA = await login(app, 'guard.a@securegate.test');
  residentA = await login(app, 'resident.a@securegate.test');
  residentB = await login(app, 'resident.b@securegate.test');
});

async function residentInvites(session: Session, overrides: object = {}) {
  return request(app)
    .post('/api/v1/visits')
    .set(session.auth)
    .send({ visitor: guest, purpose: 'Family visit', expectedArrivalAt: inHours(3), vehiclePlate: ' wxy 1234 ', ...overrides });
}

describe('pre-registration', () => {
  it('a resident invites a guest to their own unit; unit, host and property are filled in by the server', async () => {
    const res = await residentInvites(residentA);
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      status: 'EXPECTED',
      source: 'PRE_REGISTERED',
      vehiclePlate: 'WXY 1234',
      visitor: { fullName: 'Ali Hassan' },
      unit: { id: world.unitA.id, label: 'A-01-01' },
      property: { id: world.propertyA.id, code: 'ALPHA' },
      host: { id: world.residentA.id },
    });
    expect(await prisma.auditLog.count({ where: { action: 'visit.create' } })).toBe(1);
  });

  it("a resident cannot invite to someone else's unit or reuse a visitor id", async () => {
    const otherUnit = await residentInvites(residentA, { unitId: world.unitB.id });
    expect(otherUnit.status).toBe(422);
    const visitor = await prisma.visitor.create({ data: { fullName: 'X', phone: '+1-303-555-0111', createdById: world.admin.id } });
    const byId = await request(app)
      .post('/api/v1/visits')
      .set(residentA.auth)
      .send({ visitorId: visitor.id, purpose: 'x', expectedArrivalAt: inHours(1) });
    expect(byId.status).toBe(422);
  });

  it('arrival must be within the allowed window', async () => {
    const past = await residentInvites(residentA, { expectedArrivalAt: inHours(-5) });
    expect(past.status).toBe(422);
    const farFuture = await residentInvites(residentA, { expectedArrivalAt: inHours(24 * 120) });
    expect(farFuture.status).toBe(422);
  });

  it('validation: either visitorId or visitor, and departure after arrival', async () => {
    const neither = await request(app).post('/api/v1/visits').set(admin.auth).send({ purpose: 'x', expectedArrivalAt: inHours(1), unitId: world.unitA.id });
    expect(neither.status).toBe(400);
    const backwards = await residentInvites(residentA, { expectedDepartureAt: inHours(1) });
    expect(backwards.status).toBe(400);
    expect(backwards.body.error.details[0].path).toBe('expectedDepartureAt');
  });

  it('a guard registers a visit at an assigned property, with a host who lives there', async () => {
    const res = await request(app)
      .post('/api/v1/visits')
      .set(guardA.auth)
      .send({ visitor: guest, unitId: world.unitA.id, hostUserId: world.residentA.id, purpose: 'Parcel', expectedArrivalAt: inHours(0.5) });
    expect(res.status).toBe(201);
    expect(res.body.data.host.id).toBe(world.residentA.id);
  });

  it("a guard cannot register at another property (404) or name a host from another unit (422)", async () => {
    const otherProperty = await request(app)
      .post('/api/v1/visits')
      .set(guardA.auth)
      .send({ visitor: guest, unitId: world.unitB.id, purpose: 'x', expectedArrivalAt: inHours(1) });
    expect(otherProperty.status).toBe(404);
    const wrongHost = await request(app)
      .post('/api/v1/visits')
      .set(guardA.auth)
      .send({ visitor: guest, unitId: world.unitA.id, hostUserId: world.residentB.id, purpose: 'x', expectedArrivalAt: inHours(1) });
    expect(wrongHost.status).toBe(422);
  });
});

describe('scope', () => {
  it('residents see only visits they host; guards only their properties; admins everything', async () => {
    const a = (await residentInvites(residentA)).body.data.id as string;
    const b = (await residentInvites(residentB)).body.data.id as string;

    const ids = async (s: Session) =>
      ((await request(app).get('/api/v1/visits').set(s.auth)).body.data as { id: string }[]).map((v) => v.id).sort();
    expect(await ids(residentA)).toEqual([a]);
    expect(await ids(guardA)).toEqual([a]);
    expect(await ids(admin)).toEqual([a, b].sort());

    expect((await request(app).get(`/api/v1/visits/${b}`).set(residentA.auth)).status).toBe(404);
    expect((await request(app).get(`/api/v1/visits/${b}`).set(guardA.auth)).status).toBe(404);
  });

  it('guards only find visitors who visited their properties', async () => {
    await residentInvites(residentA, { visitor: { fullName: 'Mei Ong', phone: '+1-303-555-0112' } });
    await residentInvites(residentB, { visitor: { fullName: 'Ravi Kumar', phone: '+1-303-555-0113' } });
    const names = async (s: Session) =>
      ((await request(app).get('/api/v1/visitors').set(s.auth)).body.data as { fullName: string }[]).map((v) => v.fullName);
    expect(await names(guardA)).toEqual(['Mei Ong']);
    expect(await names(admin)).toEqual(['Mei Ong', 'Ravi Kumar']);
  });

  it('search matches visitor name, phone and plate', async () => {
    await residentInvites(residentA);
    for (const q of ['ali', '0110', 'wxy']) {
      const res = await request(app).get(`/api/v1/visits?search=${q}`).set(admin.auth);
      expect(res.body.meta.total, q).toBe(1);
    }
  });

  it('GET /visits/active lists checked-in visits only', async () => {
    const id = (await residentInvites(residentA)).body.data.id as string;
    await prisma.visit.update({ where: { id }, data: { status: 'CHECKED_IN', checkedInAt: new Date() } });
    await residentInvites(residentA, { visitor: { fullName: 'Still Expected', phone: '+1-303-555-0114' } });
    const res = await request(app).get('/api/v1/visits/active').set(guardA.auth);
    expect(res.body.data.map((v: { id: string }) => v.id)).toEqual([id]);
  });
});

describe('edit and cancel', () => {
  it('a resident edits and cancels their own expected visit; the active pass is revoked', async () => {
    const id = (await residentInvites(residentA)).body.data.id as string;
    await prisma.visitorPass.create({
      data: { visitId: id, validFrom: new Date(), validUntil: new Date(Date.now() + 3_600_000), issuedById: world.residentA.id },
    });

    const edited = await request(app).patch(`/api/v1/visits/${id}`).set(residentA.auth).send({ purpose: 'Birthday dinner' });
    expect(edited.status).toBe(200);
    expect(edited.body.data.purpose).toBe('Birthday dinner');

    const cancelled = await request(app).post(`/api/v1/visits/${id}/cancel`).set(residentA.auth).send({ reason: 'Plans changed' });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.status).toBe('CANCELLED');
    expect(await prisma.visitorPass.count({ where: { visitId: id, revokedAt: null } })).toBe(0);
  });

  it('only EXPECTED visits can change: 409 INVALID_STATUS_TRANSITION otherwise', async () => {
    const id = (await residentInvites(residentA)).body.data.id as string;
    await prisma.visit.update({ where: { id }, data: { status: 'CHECKED_IN', checkedInAt: new Date() } });
    const edit = await request(app).patch(`/api/v1/visits/${id}`).set(residentA.auth).send({ purpose: 'x' });
    expect(edit.status).toBe(409);
    expect(edit.body.error.code).toBe('INVALID_STATUS_TRANSITION');
    const cancel = await request(app).post(`/api/v1/visits/${id}/cancel`).set(residentA.auth).send({});
    expect(cancel.status).toBe(409);
  });

  it('two simultaneous cancels: exactly one succeeds', async () => {
    const id = (await residentInvites(residentA)).body.data.id as string;
    const results = await Promise.all([
      request(app).post(`/api/v1/visits/${id}/cancel`).set(residentA.auth).send({}),
      request(app).post(`/api/v1/visits/${id}/cancel`).set(admin.auth).send({}),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await prisma.auditLog.count({ where: { action: 'visit.cancel' } })).toBe(1);
  });

  it("a resident cannot touch another resident's visit (404)", async () => {
    const id = (await residentInvites(residentB)).body.data.id as string;
    expect((await request(app).post(`/api/v1/visits/${id}/cancel`).set(residentA.auth).send({})).status).toBe(404);
  });
});
