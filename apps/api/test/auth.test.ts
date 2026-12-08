/**
 * Authentication flows against a real PostgreSQL test database.
 */
import { SignJWT } from 'jose';
import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { TEST_PASSWORD, createWorld, resetDatabase, type World } from './helpers/db.js';
import { getSetCookie, login } from './helpers/http.js';

const app = createApp();
let world: World;

beforeEach(async () => {
  await resetDatabase();
  world = await createWorld();
});

describe('POST /auth/login', () => {
  it('web client: returns an access token and sets the refresh token as a locked-down cookie', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'ADMIN@securegate.test ', password: TEST_PASSWORD, client: 'web' });

    expect(res.status).toBe(200);
    expect(res.body.data.tokenType).toBe('Bearer');
    expect(res.body.data.accessToken).toEqual(expect.any(String));
    expect(res.body.data.refreshToken).toBeUndefined(); // never in the body for web
    expect(res.body.data.user).toMatchObject({ email: 'admin@securegate.test', role: 'ADMIN' });
    expect(res.headers['cache-control']).toBe('no-store');

    const cookie = getSetCookie(res, 'sg_refresh');
    expect(cookie).toBeDefined();
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(cookie).toMatch(/Path=\/api\/v1\/auth/);

    // The session marker for the web app's proxy.ts: visible to every path, contains no secret.
    const marker = getSetCookie(res, 'sg_session');
    expect(marker).toMatch(/^sg_session=1;/);
    expect(marker).toMatch(/Path=\/;/);
    expect(marker).toMatch(/HttpOnly/i);
  });

  it('web logout clears both cookies', async () => {
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@securegate.test', password: TEST_PASSWORD, client: 'web' });
    const res = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${login.body.data.accessToken}`);
    expect(res.status).toBe(204);
    expect(getSetCookie(res, 'sg_refresh')).toMatch(/Expires=Thu, 01 Jan 1970/);
    expect(getSetCookie(res, 'sg_session')).toMatch(/Expires=Thu, 01 Jan 1970/);
  });

  it('mobile client: returns the refresh token in the body and sets no cookie', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'guard.a@securegate.test', password: TEST_PASSWORD, client: 'mobile' });
    expect(res.status).toBe(200);
    expect(res.body.data.refreshToken).toEqual(expect.any(String));
    expect(getSetCookie(res, 'sg_refresh')).toBeUndefined();
    expect(res.body.data.user.properties).toEqual([
      { id: world.propertyA.id, name: 'Alpha Tower', code: 'ALPHA' },
    ]);
  });

  it('wrong password and unknown email get the same 401 INVALID_CREDENTIALS', async () => {
    const wrong = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@securegate.test', password: 'nope-nope-nope', client: 'web' });
    const unknown = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'nobody@securegate.test', password: 'nope-nope-nope', client: 'web' });

    for (const res of [wrong, unknown]) {
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
      expect(res.body.error.message).toBe('Email or password is incorrect.');
      expect(res.body.error.requestId).toEqual(expect.any(String));
    }
  });

  it('rejects a deactivated user with the same generic error', async () => {
    await prisma.user.update({ where: { id: world.guardA.id }, data: { isActive: false } });
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'guard.a@securegate.test', password: TEST_PASSWORD, client: 'web' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('writes audit records for successful and failed logins (without the password)', async () => {
    await login(app, 'admin@securegate.test');
    await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@securegate.test', password: 'wrong-password', client: 'web' });

    const logs = await prisma.auditLog.findMany({ orderBy: { id: 'asc' } });
    expect(logs.map((l) => l.action)).toEqual(['auth.login', 'auth.login_failed']);
    expect(logs[1]?.metadata).toEqual({ email: 'admin@securegate.test', reason: 'WRONG_PASSWORD' });
    // audit_logs.id is a BIGINT (JS BigInt), which JSON.stringify cannot handle: check the text fields
    expect(JSON.stringify(logs.map((l) => ({ ...l, id: String(l.id) })))).not.toContain('wrong-password');
  });

  it('stores only a hash of the refresh token', async () => {
    const session = await login(app, 'admin@securegate.test');
    const rows = await prisma.refreshToken.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.tokenHash).not.toBe(session.refreshToken);
    expect(rows[0]?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('access tokens', () => {
  it('GET /auth/me works with a valid token', async () => {
    const session = await login(app, 'resident.a@securegate.test');
    const res = await request(app).get('/api/v1/auth/me').set(session.auth);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      email: 'resident.a@securegate.test',
      role: 'RESIDENT',
      unit: { id: world.unitA.id, label: 'A-01-01', propertyId: world.propertyA.id },
    });
  });

  it('401 UNAUTHENTICATED without a token or with a tampered token', async () => {
    const none = await request(app).get('/api/v1/auth/me');
    expect(none.status).toBe(401);
    expect(none.body.error.code).toBe('UNAUTHENTICATED');

    const session = await login(app, 'admin@securegate.test');
    const tampered = session.accessToken.slice(0, -2) + (session.accessToken.endsWith('A') ? 'BB' : 'AA');
    const bad = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${tampered}`);
    expect(bad.status).toBe(401);
    expect(bad.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('401 TOKEN_EXPIRED for an expired (but correctly signed) token', async () => {
    const key = new TextEncoder().encode(process.env.JWT_ACCESS_SECRET);
    const past = Math.floor(Date.now() / 1000) - 3600;
    const expired = await new SignJWT({ role: 'ADMIN', sid: crypto.randomUUID() })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(world.admin.id)
      .setIssuer('securegate-api')
      .setAudience('securegate-clients')
      .setIssuedAt(past - 900)
      .setExpirationTime(past)
      .sign(key);
    const res = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${expired}`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('TOKEN_EXPIRED');
  });

  it('a deactivated user is rejected on the very next request (FR-1.1), not after 15 minutes', async () => {
    const session = await login(app, 'guard.a@securegate.test');
    expect((await request(app).get('/api/v1/auth/me').set(session.auth)).status).toBe(200);
    await prisma.user.update({ where: { id: world.guardA.id }, data: { isActive: false } });
    const res = await request(app).get('/api/v1/auth/me').set(session.auth);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });
});

describe('POST /auth/refresh', () => {
  it('rotates: returns a new refresh token, and the new one works', async () => {
    const first = await login(app, 'admin@securegate.test');
    const r1 = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: first.refreshToken });
    expect(r1.status).toBe(200);
    const second: string = r1.body.data.refreshToken;
    expect(second).toEqual(expect.any(String));
    expect(second).not.toBe(first.refreshToken);

    const r2 = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: second });
    expect(r2.status).toBe(200);

    // All three tokens share one family (one login session).
    const families = new Set((await prisma.refreshToken.findMany()).map((t) => t.familyId));
    expect(families.size).toBe(1);
  });

  it('reuse detection: replaying an old token returns REFRESH_TOKEN_REUSED and kills the whole session', async () => {
    const first = await login(app, 'admin@securegate.test');
    const rotated = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: first.refreshToken });
    const current: string = rotated.body.data.refreshToken;

    // An attacker (or a buggy client) replays the OLD token
    const replay = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: first.refreshToken });
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('REFRESH_TOKEN_REUSED');

    // …so even the legitimate newest token is now dead
    const afterwards = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: current });
    expect(afterwards.status).toBe(401);

    const audit = await prisma.auditLog.findFirst({ where: { action: 'auth.refresh_token_reused' } });
    expect(audit).not.toBeNull();
  });

  it('two simultaneous refreshes with the same token: exactly one succeeds', async () => {
    const session = await login(app, 'admin@securegate.test');
    const [a, b] = await Promise.all([
      request(app).post('/api/v1/auth/refresh').send({ refreshToken: session.refreshToken }),
      request(app).post('/api/v1/auth/refresh').send({ refreshToken: session.refreshToken }),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([200, 401]);
  });

  it('web: refreshes from the cookie and sets a new cookie', async () => {
    const agent = request.agent(app); // keeps cookies between requests, like a browser
    await agent
      .post('/api/v1/auth/login')
      .send({ email: 'admin@securegate.test', password: TEST_PASSWORD, client: 'web' })
      .expect(200);
    const res = await agent.post('/api/v1/auth/refresh').set('Origin', 'http://localhost:3000').send({});
    expect(res.status).toBe(200);
    expect(res.body.data.refreshToken).toBeUndefined();
    expect(getSetCookie(res, 'sg_refresh')).toBeDefined();
  });

  it('web: a cookie refresh from a foreign Origin is refused with 403', async () => {
    const agent = request.agent(app);
    await agent
      .post('/api/v1/auth/login')
      .send({ email: 'admin@securegate.test', password: TEST_PASSWORD, client: 'web' })
      .expect(200);
    const res = await agent.post('/api/v1/auth/refresh').set('Origin', 'https://evil.example').send({});
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ORIGIN_NOT_ALLOWED');
  });

  it('401 for an unknown token or no token at all', async () => {
    const unknown = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: 'not-a-real-token' });
    expect(unknown.status).toBe(401);
    const none = await request(app).post('/api/v1/auth/refresh').send({});
    expect(none.status).toBe(401);
  });
});

describe('logout', () => {
  it('POST /auth/logout ends the current session only', async () => {
    const phone = await login(app, 'admin@securegate.test');
    const laptop = await login(app, 'admin@securegate.test');

    const res = await request(app).post('/api/v1/auth/logout').set(phone.auth);
    expect(res.status).toBe(204);

    expect((await request(app).post('/api/v1/auth/refresh').send({ refreshToken: phone.refreshToken })).status).toBe(401);
    expect((await request(app).post('/api/v1/auth/refresh').send({ refreshToken: laptop.refreshToken })).status).toBe(200);
  });

  it('POST /auth/logout-all ends every session', async () => {
    const phone = await login(app, 'admin@securegate.test');
    const laptop = await login(app, 'admin@securegate.test');
    expect((await request(app).post('/api/v1/auth/logout-all').set(phone.auth)).status).toBe(204);
    for (const s of [phone, laptop]) {
      expect((await request(app).post('/api/v1/auth/refresh').send({ refreshToken: s.refreshToken })).status).toBe(401);
    }
  });
});

describe('POST /auth/change-password', () => {
  it('422 WRONG_PASSWORD when the current password is wrong', async () => {
    const session = await login(app, 'resident.a@securegate.test');
    const res = await request(app)
      .post('/api/v1/auth/change-password')
      .set(session.auth)
      .send({ currentPassword: 'not-my-password', newPassword: 'A-brand-new-passphrase' });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('WRONG_PASSWORD');
  });

  it('changes the password, keeps this session, ends the others', async () => {
    const here = await login(app, 'resident.a@securegate.test');
    const elsewhere = await login(app, 'resident.a@securegate.test');

    const res = await request(app)
      .post('/api/v1/auth/change-password')
      .set(here.auth)
      .send({ currentPassword: TEST_PASSWORD, newPassword: 'A-brand-new-passphrase' });
    expect(res.status).toBe(204);

    expect((await request(app).post('/api/v1/auth/refresh').send({ refreshToken: here.refreshToken })).status).toBe(200);
    expect((await request(app).post('/api/v1/auth/refresh').send({ refreshToken: elsewhere.refreshToken })).status).toBe(401);

    await expect(login(app, 'resident.a@securegate.test')).rejects.toThrow(/401/);
    await expect(login(app, 'resident.a@securegate.test', 'A-brand-new-passphrase')).resolves.toBeDefined();
  });
});

describe('rate limiting', () => {
  let limitedApp: ReturnType<typeof createApp>;
  beforeAll(() => {
    limitedApp = createApp({ rateLimits: { loginPerMinute: 3 } });
  });

  it('blocks the 4th login attempt for the same email within a minute with 429 RATE_LIMITED', async () => {
    const attempt = () =>
      request(limitedApp)
        .post('/api/v1/auth/login')
        .send({ email: 'admin@securegate.test', password: 'wrong-password', client: 'web' });
    for (let i = 0; i < 3; i++) expect((await attempt()).status).toBe(401);

    const blocked = await attempt();
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect(blocked.headers['retry-after']).toBeDefined();

    // A different email from the same IP is still allowed
    const other = await request(limitedApp)
      .post('/api/v1/auth/login')
      .send({ email: 'guard.a@securegate.test', password: TEST_PASSWORD, client: 'web' });
    expect(other.status).toBe(200);
  });
});
