import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';

describe('DMs, Reactions, Attachments, Friends & Notifications security', () => {
  const app = createApp();
  const sampleId = '11111111-1111-1111-1111-111111111111';

  it('rejects unauthenticated DM endpoints with 401', async () => {
    const list = await request(app).get('/api/v1/dms');
    const create = await request(app).post('/api/v1/dms').send({ recipientId: sampleId });
    const msgs = await request(app).get(`/api/v1/dms/${sampleId}/messages`);
    expect(list.status).toBe(401);
    expect(create.status).toBe(401);
    expect(msgs.status).toBe(401);
  });

  it('rejects unauthenticated reaction and attachment endpoints with 401', async () => {
    const react = await request(app)
      .post(`/api/v1/messages/${sampleId}/reactions`)
      .send({ emoji: '👍' });
    const upload = await request(app).post('/api/v1/attachments/upload');
    const download = await request(app).get(`/api/v1/attachments/${sampleId}`);
    expect(react.status).toBe(401);
    expect(upload.status).toBe(401);
    expect(download.status).toBe(401);
  });

  it('rejects unauthenticated friends and notifications endpoints with 401', async () => {
    const friends = await request(app).get('/api/v1/friends');
    const reqFriend = await request(app)
      .post('/api/v1/friends/request')
      .send({ username: 'demo' });
    const notifs = await request(app).get('/api/v1/notifications');
    expect(friends.status).toBe(401);
    expect(reqFriend.status).toBe(401);
    expect(notifs.status).toBe(401);
  });
});
