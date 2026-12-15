import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';

describe('Servers, Invites & Avatar route protection', () => {
  const app = createApp();

  it('rejects unauthenticated GET /api/v1/servers with 401', async () => {
    const res = await request(app).get('/api/v1/servers');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('rejects unauthenticated POST /api/v1/servers with 401', async () => {
    const res = await request(app).post('/api/v1/servers').send({ name: 'Test Guild' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('rejects unauthenticated POST /api/v1/auth/avatar with 401', async () => {
    const res = await request(app).post('/api/v1/auth/avatar');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('rejects unauthenticated invite join with 401', async () => {
    const res = await request(app).post('/api/v1/invites/abc12345/join');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('rejects overly long invite code preview with 400', async () => {
    const res = await request(app).get(`/api/v1/invites/${'a'.repeat(40)}`);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_INVITE_CODE');
  });
});
