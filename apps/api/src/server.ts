import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { closeDatabase } from './db/index.js';
import { setupSocketServer } from './socket/index.js';

const app = createApp();
const httpServer = http.createServer(app);

export const io = setupSocketServer(httpServer);

httpServer.listen(env.PORT, () => {
  console.log(`[aether-api] listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
});

function shutdown(signal: string) {
  console.log(`[aether-api] received ${signal}, shutting down gracefully...`);
  io.close(() => {
    httpServer.close(() => {
      void closeDatabase().finally(() => {
        process.exit(0);
      });
    });
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
