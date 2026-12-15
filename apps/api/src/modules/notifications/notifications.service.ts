import { and, desc, eq } from 'drizzle-orm';
import type { NotificationItem, NotificationType } from '@aether/shared';
import { getDb } from '../../db/index.js';
import { notifications, profiles } from '../../db/schema/index.js';
import { emitNotification } from '../../socket/bus.js';

export async function createNotification(input: {
  userId: string;
  actorId?: string | null;
  type: NotificationType;
  title: string;
  body: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  if (input.actorId && input.actorId === input.userId) return;

  const db = getDb();
  const [created] = await db
    .insert(notifications)
    .values({
      userId: input.userId,
      actorId: input.actorId ?? null,
      type: input.type,
      title: input.title,
      body: input.body,
      metadata: input.metadata ?? {},
    })
    .returning();

  if (!created) return;

  let actor: NotificationItem['actor'] = null;
  if (created.actorId) {
    const [row] = await db
      .select({
        id: profiles.id,
        username: profiles.username,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
        status: profiles.status,
      })
      .from(profiles)
      .where(eq(profiles.id, created.actorId))
      .limit(1);
    actor = row ?? null;
  }

  emitNotification(input.userId, {
    id: created.id,
    userId: created.userId,
    actorId: created.actorId,
    type: created.type,
    title: created.title,
    body: created.body,
    metadata: created.metadata,
    isRead: created.isRead,
    createdAt: created.createdAt.toISOString(),
    actor,
  });
}

export async function listUserNotifications(userId: string): Promise<NotificationItem[]> {
  const db = getDb();
  const rows = await db
    .select({
      notification: notifications,
      actor: {
        id: profiles.id,
        username: profiles.username,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
        status: profiles.status,
      },
    })
    .from(notifications)
    .leftJoin(profiles, eq(notifications.actorId, profiles.id))
    .where(eq(notifications.userId, userId))
    .orderBy(desc(notifications.createdAt))
    .limit(50);

  return rows.map(({ notification, actor }) => ({
    id: notification.id,
    userId: notification.userId,
    actorId: notification.actorId,
    type: notification.type,
    title: notification.title,
    body: notification.body,
    metadata: notification.metadata,
    isRead: notification.isRead,
    createdAt: notification.createdAt.toISOString(),
    actor: actor?.id ? actor : null,
  }));
}

export async function markNotificationRead(notificationId: string, userId: string): Promise<void> {
  const db = getDb();
  await db
    .update(notifications)
    .set({ isRead: true })
    .where(and(eq(notifications.id, notificationId), eq(notifications.userId, userId)));
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  const db = getDb();
  await db
    .update(notifications)
    .set({ isRead: true })
    .where(eq(notifications.userId, userId));
}
