/**
 * Health endpoints, request IDs, security headers, docs, and the 404 shape.
 */
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

const app = createApp();

describe('health', () => {
  it('GET /health/live → 200 without touching the database', async () => {
    const res = await request(app).get('/api/v1/health/live');
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('ok');
  });

  it('GET /health/ready → 200 when the database answers', async () => {
    const res = await request(app).get('/api/v1/health/ready');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ status: 'ok', database: 'up' });
  });
});

describe('cross-cutting behaviour', () => {
  it('generates an X-Request-Id, or keeps a valid incoming one', async () => {
    const generated = await request(app).get('/api/v1/health/live');
    expect(generated.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    const kept = await request(app).get('/api/v1/health/live').set('X-Request-Id', 'nginx-abc-123');
    expect(kept.headers['x-request-id']).toBe('nginx-abc-123');
  });

  it('unknown routes → 404 in the standard error shape, with the request id', async () => {
    const res = await request(app).get('/api/v1/nope').set('X-Request-Id', 'trace-me');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: { code: 'NOT_FOUND', message: 'No route for GET /api/v1/nope.', requestId: 'trace-me' },
    });
  });

  it('sends security headers and hides the framework', async () => {
    const res = await request(app).get('/api/v1/health/live');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['ratelimit-policy']).toBeDefined();
  });

  it('CORS: allowed origin gets headers, a foreign origin does not', async () => {
    const allowed = await request(app).get('/api/v1/health/live').set('Origin', 'http://localhost:3000');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    const foreign = await request(app).get('/api/v1/health/live').set('Origin', 'https://evil.example');
    expect(foreign.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('serves the OpenAPI document', async () => {
    const res = await request(app).get('/api/v1/openapi.json');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.1.0');
    expect(Object.keys(res.body.paths)).toContain('/auth/login');
  });
});
