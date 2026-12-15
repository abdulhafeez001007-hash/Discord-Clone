import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';

describe('Calls / LiveKit endpoints security', () => {
  const app = createApp();
  const sampleId = '11111111-1111-1111-1111-111111111111';

  it('rejects unauthenticated POST /api/v1/calls/token with 401', async () => {
    const res = await request(app)
      .post('/api/v1/calls/token')
      .send({ channelId: sampleId });
    expect(res.status).toBe(401);
  });

  it('rejects unauthenticated GET /api/v1/calls/active with 401', async () => {
    const res = await request(app).get(`/api/v1/calls/active?channelId=${sampleId}`);
    expect(res.status).toBe(401);
  });

  it('rejects unauthenticated POST /api/v1/calls/:id/leave with 401', async () => {
    const res = await request(app).post(`/api/v1/calls/${sampleId}/leave`);
    expect(res.status).toBe(401);
  });
});
