import http from 'node:http';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';
import { setupSocketServer } from '../../socket/index.js';

describe('Messages & Search route protection', () => {
  const app = createApp();
  const sampleId = '11111111-1111-1111-1111-111111111111';

  it('rejects unauthenticated GET channel messages with 401', async () => {
    const res = await request(app).get(`/api/v1/channels/${sampleId}/messages`);
    expect(res.status).toBe(401);
  });

  it('rejects unauthenticated POST channel message with 401', async () => {
    const res = await request(app)
      .post(`/api/v1/channels/${sampleId}/messages`)
      .send({ content: 'hello' });
    expect(res.status).toBe(401);
  });

  it('rejects unauthenticated PATCH message with 401', async () => {
    const res = await request(app)
      .patch(`/api/v1/messages/${sampleId}`)
      .send({ content: 'edited' });
    expect(res.status).toBe(401);
  });

  it('rejects unauthenticated DELETE message with 401', async () => {
    const res = await request(app).delete(`/api/v1/messages/${sampleId}`);
    expect(res.status).toBe(401);
  });

  it('rejects unauthenticated unread and search endpoints with 401', async () => {
    const unread = await request(app).get(`/api/v1/servers/${sampleId}/unread`);
    const search = await request(app).get(`/api/v1/servers/${sampleId}/messages/search?q=hi`);
    expect(unread.status).toBe(401);
    expect(search.status).toBe(401);
  });

  it('initializes Socket.IO server cleanly on an HTTP server', async () => {
    const server = http.createServer(app);
    const io = setupSocketServer(server);
    expect(io).toBeDefined();
    await new Promise<void>((resolve) => io.close(() => resolve()));
  });
});
