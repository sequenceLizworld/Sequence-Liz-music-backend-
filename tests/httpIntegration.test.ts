import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Server } from 'http';
import { createApp } from '../src/app';

describe('Stage 11 — HTTP Server, CORS, Validation & Error Envelope Integration', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('GET /monitoring/health returns 200 HEALTHY envelope with X-Request-Id header', async () => {
    const res = await fetch(`${baseUrl}/monitoring/health`);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(res.headers.get('x-request-id')).toBeTruthy();
    expect(body).toMatchObject({
      success: true,
      data: {
        service: 'sequence-liz-music-backend',
        status: 'HEALTHY',
      },
    });
  });

  it('rejects disallowed CORS origins with 403 CORS_FORBIDDEN', async () => {
    const res = await fetch(`${baseUrl}/monitoring/health`, {
      headers: { Origin: 'https://evil-untrusted-site.example.com' },
    });
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body).toMatchObject({
      success: false,
      error: { code: 'CORS_FORBIDDEN' },
    });
  });

  it('returns structured 404 ROUTE_NOT_FOUND for unknown routes', async () => {
    const res = await fetch(`${baseUrl}/non-existent-endpoint`);
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body).toMatchObject({
      success: false,
      error: { code: 'ROUTE_NOT_FOUND' },
    });
  });

  it('rejects malformed JSON bodies with 400 INVALID_JSON_PAYLOAD', async () => {
    const res = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"email": "broken-json"',
    });
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body).toMatchObject({
      success: false,
      error: { code: 'INVALID_JSON_PAYLOAD' },
    });
  });

  it('rejects invalid UUID on GET /profile/public/:userId with 400 INVALID_USER_ID', async () => {
    const res = await fetch(`${baseUrl}/profile/public/not-a-valid-uuid`);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body).toMatchObject({
      success: false,
      error: { code: 'INVALID_USER_ID' },
    });
  });

  it('rejects unauthenticated POST /auth/claim-super-admin with 401 MISSING_AUTH_HEADER', async () => {
    const res = await fetch(`${baseUrl}/auth/claim-super-admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'Password123', claimSecret: 'some-secret' }),
    });
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body).toMatchObject({
      success: false,
      error: { code: 'MISSING_AUTH_HEADER' },
    });
  });
});
