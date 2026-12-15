import type http from 'node:http';
import { eq } from 'drizzle-orm';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { z } from 'zod';
import {
  PERMISSIONS,
  SOCKET_EVENTS,
  userStatusSchema,
  type TypingUpdatePayload,
} from '@aether/shared';
import { env } from '../config/env.js';
import { getDb } from '../db/index.js';
import { profiles, serverMembers } from '../db/schema/index.js';
import { requireChannelPermission } from '../lib/permissions.js';
import { getSupabaseAdmin } from '../lib/supabase.js';
import { ensureProfileForAuthUser } from '../modules/auth/auth.service.js';
import { requireConversationMember } from '../modules/dms/dms.service.js';
import { emitPresenceUpdate, setSocketServer } from './bus.js';

interface SocketUserData {
  userId: string;
  username: string;
  displayName: string;
  serverIds: string[];
}

const uuidSchema = z.string().uuid();
const userSockets = new Map<string, Set<string>>();

async function getUserServerIds(userId: string): Promise<string[]> {
  const db = getDb();
  const rows = await db
    .select({ serverId: serverMembers.serverId })
    .from(serverMembers)
    .where(eq(serverMembers.userId, userId));
  return rows.map((r) => r.serverId);
}

function extractSocketToken(socket: Socket): string | null {
  const authToken =
    typeof socket.handshake.auth?.token === 'string' ? socket.handshake.auth.token : null;
  if (authToken) return authToken.trim();

  const header = socket.handshake.headers.authorization;
  if (typeof header === 'string' && header.toLowerCase().startsWith('bearer ')) {
    return header.slice(7).trim();
  }
  return null;
}

export function setupSocketServer(httpServer: http.Server): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: env.CORS_ORIGIN.split(',').map((origin) => origin.trim()),
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  setSocketServer(io);

  io.use(async (socket, next) => {
    try {
      const token = extractSocketToken(socket);
      if (!token) {
        next(new Error('UNAUTHORIZED'));
        return;
      }

      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase.auth.getUser(token);
      if (error || !data.user) {
        next(new Error('INVALID_TOKEN'));
        return;
      }

      const profile = await ensureProfileForAuthUser(data.user);
      const serverIds = await getUserServerIds(data.user.id);

      const userData: SocketUserData = {
        userId: data.user.id,
        username: profile.username,
        displayName: profile.displayName,
        serverIds,
      };
      socket.data.user = userData;
      next();
    } catch {
      next(new Error('AUTH_ERROR'));
    }
  });

  io.on('connection', (socket) => {
    const userData = socket.data.user as SocketUserData | undefined;
    if (!userData) {
      socket.disconnect(true);
      return;
    }

    const { userId, username, displayName, serverIds } = userData;

    void socket.join(`user:${userId}`);
    for (const serverId of serverIds) {
      void socket.join(`server:${serverId}`);
    }

    const sockets = userSockets.get(userId) ?? new Set<string>();
    const wasOffline = sockets.size === 0;
    sockets.add(socket.id);
    userSockets.set(userId, sockets);

    // Register event listeners synchronously before async presence DB sync
    socket.emit('system:hello', {
      message: 'Connected to Aether realtime gateway',
      socketId: socket.id,
      userId,
    });

    socket.on(
      SOCKET_EVENTS.CHANNEL_JOIN,
      async (
        payload: { channelId?: string },
        ack?: (res: { ok: boolean; error?: string }) => void,
      ) => {
        try {
          const channelId = uuidSchema.parse(payload?.channelId);
          await requireChannelPermission(channelId, userId, PERMISSIONS.VIEW_CHANNEL);
          await socket.join(`channel:${channelId}`);
          ack?.({ ok: true });
        } catch (err) {
          ack?.({
            ok: false,
            error: err instanceof Error ? err.message : 'Unable to join channel',
          });
        }
      },
    );

    socket.on(SOCKET_EVENTS.CHANNEL_LEAVE, async (payload: { channelId?: string }) => {
      const parsed = uuidSchema.safeParse(payload?.channelId);
      if (!parsed.success) return;
      const room = `channel:${parsed.data}`;
      await socket.leave(room);

      const stopPayload: TypingUpdatePayload = {
        channelId: parsed.data,
        conversationId: null,
        userId,
        username,
        displayName,
        isTyping: false,
      };
      socket.to(room).emit(SOCKET_EVENTS.TYPING_UPDATE, stopPayload);
    });

    socket.on(
      SOCKET_EVENTS.DM_JOIN,
      async (
        payload: { conversationId?: string },
        ack?: (res: { ok: boolean; error?: string }) => void,
      ) => {
        try {
          const conversationId = uuidSchema.parse(payload?.conversationId);
          await requireConversationMember(conversationId, userId);
          await socket.join(`dm:${conversationId}`);
          ack?.({ ok: true });
        } catch (err) {
          ack?.({
            ok: false,
            error: err instanceof Error ? err.message : 'Unable to join conversation',
          });
        }
      },
    );

    socket.on(SOCKET_EVENTS.DM_LEAVE, async (payload: { conversationId?: string }) => {
      const parsed = uuidSchema.safeParse(payload?.conversationId);
      if (!parsed.success) return;
      const room = `dm:${parsed.data}`;
      await socket.leave(room);

      const stopPayload: TypingUpdatePayload = {
        channelId: null,
        conversationId: parsed.data,
        userId,
        username,
        displayName,
        isTyping: false,
      };
      socket.to(room).emit(SOCKET_EVENTS.TYPING_UPDATE, stopPayload);
    });

    socket.on(
      SOCKET_EVENTS.TYPING_START,
      (payload: { channelId?: string; conversationId?: string }) => {
        const ch = uuidSchema.safeParse(payload?.channelId);
        const dm = uuidSchema.safeParse(payload?.conversationId);
        if (ch.success) {
          const room = `channel:${ch.data}`;
          if (!socket.rooms.has(room)) return;
          socket.to(room).emit(SOCKET_EVENTS.TYPING_UPDATE, {
            channelId: ch.data,
            conversationId: null,
            userId,
            username,
            displayName,
            isTyping: true,
          } satisfies TypingUpdatePayload);
        } else if (dm.success) {
          const room = `dm:${dm.data}`;
          if (!socket.rooms.has(room)) return;
          socket.to(room).emit(SOCKET_EVENTS.TYPING_UPDATE, {
            channelId: null,
            conversationId: dm.data,
            userId,
            username,
            displayName,
            isTyping: true,
          } satisfies TypingUpdatePayload);
        }
      },
    );

    socket.on(
      SOCKET_EVENTS.TYPING_STOP,
      (payload: { channelId?: string; conversationId?: string }) => {
        const ch = uuidSchema.safeParse(payload?.channelId);
        const dm = uuidSchema.safeParse(payload?.conversationId);
        if (ch.success) {
          const room = `channel:${ch.data}`;
          if (!socket.rooms.has(room)) return;
          socket.to(room).emit(SOCKET_EVENTS.TYPING_UPDATE, {
            channelId: ch.data,
            conversationId: null,
            userId,
            username,
            displayName,
            isTyping: false,
          } satisfies TypingUpdatePayload);
        } else if (dm.success) {
          const room = `dm:${dm.data}`;
          if (!socket.rooms.has(room)) return;
          socket.to(room).emit(SOCKET_EVENTS.TYPING_UPDATE, {
            channelId: null,
            conversationId: dm.data,
            userId,
            username,
            displayName,
            isTyping: false,
          } satisfies TypingUpdatePayload);
        }
      },
    );

    socket.on(SOCKET_EVENTS.PRESENCE_SET, async (payload: { status?: string }) => {
      const parsed = userStatusSchema.safeParse(payload?.status);
      if (!parsed.success) return;

      const db = getDb();
      await db
        .update(profiles)
        .set({ status: parsed.data, lastSeenAt: new Date(), updatedAt: new Date() })
        .where(eq(profiles.id, userId));

      const latestServers = await getUserServerIds(userId);
      emitPresenceUpdate(latestServers, { userId, status: parsed.data });
    });

    socket.on('disconnect', async () => {
      const remaining = userSockets.get(userId);
      if (remaining) {
        remaining.delete(socket.id);
        if (remaining.size > 0) return;
        userSockets.delete(userId);
      }

      const db = getDb();
      await db
        .update(profiles)
        .set({ status: 'offline', lastSeenAt: new Date(), updatedAt: new Date() })
        .where(eq(profiles.id, userId));

      const latestServers = await getUserServerIds(userId);
      emitPresenceUpdate(latestServers, { userId, status: 'offline' });
    });

    if (wasOffline) {
      void (async () => {
        try {
          const db = getDb();
          const [current] = await db
            .select({ status: profiles.status, customStatus: profiles.customStatus })
            .from(profiles)
            .where(eq(profiles.id, userId))
            .limit(1);

          const nextStatus =
            current?.status === 'offline' ? 'online' : (current?.status ?? 'online');
          await db
            .update(profiles)
            .set({ status: nextStatus, lastSeenAt: new Date(), updatedAt: new Date() })
            .where(eq(profiles.id, userId));

          emitPresenceUpdate(serverIds, {
            userId,
            status: nextStatus,
            customStatus: current?.customStatus ?? null,
          });
        } catch {
          // Non-fatal presence sync
        }
      })();
    }
  });

  return io;
}
