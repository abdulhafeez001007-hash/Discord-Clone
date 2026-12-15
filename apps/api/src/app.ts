import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import type { ApiSuccessResponse, HealthResponse } from '@aether/shared';
import { env } from './config/env.js';
import { checkDatabaseHealth } from './db/index.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { callsRouter } from './modules/calls/calls.routes.js';
import { channelsRouter, serverChannelsRouter } from './modules/channels/channels.routes.js';
import { dmsRouter } from './modules/dms/dms.routes.js';
import { friendsRouter } from './modules/friends/friends.routes.js';
import { messagesRouter } from './modules/messages/messages.routes.js';
import { notificationsRouter } from './modules/notifications/notifications.routes.js';
import { rolesRouter } from './modules/roles/roles.routes.js';
import { invitesRouter } from './modules/servers/invites.routes.js';
import { serversRouter } from './modules/servers/servers.routes.js';
import { usersRouter } from './modules/users/users.routes.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((origin) => origin.trim()),
      credentials: true,
    }),
  );

  app.use(
    rateLimit({
      windowMs: 60 * 1000,
      max: 120,
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  app.get('/health', async (_req, res) => {
    const dbReady = env.NODE_ENV === 'test' ? true : await checkDatabaseHealth();
    const payload: ApiSuccessResponse<HealthResponse> = {
      success: true,
      data: {
        status: dbReady ? 'ok' : 'degraded',
        service: 'aether-api',
        version: '0.1.0',
        timestamp: new Date().toISOString(),
        uptimeSeconds: Math.floor(process.uptime()),
      },
    };
    res.status(200).json(payload);
  });

  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/users', usersRouter);
  app.use('/api/v1/servers', serversRouter);
  app.use('/api/v1/servers/:serverId', serverChannelsRouter);
  app.use('/api/v1/servers/:serverId', rolesRouter);
  app.use('/api/v1/channels', channelsRouter);
  app.use('/api/v1/invites', invitesRouter);
  app.use('/api/v1/dms', dmsRouter);
  app.use('/api/v1/friends', friendsRouter);
  app.use('/api/v1/calls', callsRouter);
  app.use('/api/v1/notifications', notificationsRouter);
  app.use('/api/v1', messagesRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
