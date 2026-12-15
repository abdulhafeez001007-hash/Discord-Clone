import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { healthResponseSchema } from '@aether/shared';
import { createApp } from './app.js';

describe('API healthcheck and error handling', () => {
  const app = createApp();

  it('returns healthy status payload matching shared Zod schema', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const parsed = healthResponseSchema.safeParse(res.body.data);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.status).toBe('ok');
      expect(parsed.data.service).toBe('aether-api');
    }
  });

  it('returns structured 404 for unknown routes', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: 'Route GET /api/v1/does-not-exist not found',
      },
    });
  });
});
