import { and, desc, eq, inArray, or } from 'drizzle-orm';
import type { FriendshipItem } from '@aether/shared';
import { getDb } from '../../db/index.js';
import { friendships, profiles } from '../../db/schema/index.js';
import { AppError } from '../../middleware/error-handler.js';
import { createNotification } from '../notifications/notifications.service.js';

export async function listFriendships(userId: string): Promise<FriendshipItem[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(friendships)
    .where(or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId)))
    .orderBy(desc(friendships.updatedAt));

  if (rows.length === 0) return [];

  const otherIds = Array.from(
    new Set(rows.map((r) => (r.requesterId === userId ? r.addresseeId : r.requesterId))),
  );

  const userRows = await db
    .select({
      id: profiles.id,
      username: profiles.username,
      displayName: profiles.displayName,
      avatarUrl: profiles.avatarUrl,
      status: profiles.status,
      customStatus: profiles.customStatus,
    })
    .from(profiles)
    .where(inArray(profiles.id, otherIds));

  const userMap = new Map(userRows.map((u) => [u.id, u]));

  return rows
    .map((row): FriendshipItem | null => {
      const isRequester = row.requesterId === userId;
      const otherId = isRequester ? row.addresseeId : row.requesterId;
      const user = userMap.get(otherId);
      if (!user) return null;

      // Hide incoming blocks so blocked users don't see who blocked them in their block list
      if (row.status === 'blocked' && !isRequester) return null;

      return {
        id: row.id,
        status: row.status,
        direction: isRequester ? 'outgoing' : 'incoming',
        createdAt: row.createdAt.toISOString(),
        user,
      };
    })
    .filter((item): item is FriendshipItem => item !== null);
}

export async function sendFriendRequest(
  userId: string,
  username: string,
): Promise<FriendshipItem> {
  const db = getDb();
  const normalized = username.replace(/^@/, '').toLowerCase().trim();

  const [target] = await db
    .select({
      id: profiles.id,
      username: profiles.username,
      displayName: profiles.displayName,
      avatarUrl: profiles.avatarUrl,
      status: profiles.status,
      customStatus: profiles.customStatus,
    })
    .from(profiles)
    .where(eq(profiles.username, normalized))
    .limit(1);

  if (!target) {
    throw new AppError(`No user found with username "${normalized}"`, 404, 'USER_NOT_FOUND');
  }
  if (target.id === userId) {
    throw new AppError('You cannot send a friend request to yourself', 400, 'CANNOT_FRIEND_SELF');
  }

  const [existing] = await db
    .select()
    .from(friendships)
    .where(
      or(
        and(eq(friendships.requesterId, userId), eq(friendships.addresseeId, target.id)),
        and(eq(friendships.requesterId, target.id), eq(friendships.addresseeId, userId)),
      ),
    )
    .limit(1);

  if (existing) {
    if (existing.status === 'blocked') {
      throw new AppError('Unable to send friend request to this user', 403, 'USER_BLOCKED');
    }
    if (existing.status === 'accepted') {
      throw new AppError('You are already friends with this user', 409, 'ALREADY_FRIENDS');
    }
    // If target already sent us a pending request, accept it automatically!
    if (existing.addresseeId === userId && existing.status === 'pending') {
      const [accepted] = await db
        .update(friendships)
        .set({ status: 'accepted', updatedAt: new Date() })
        .where(eq(friendships.id, existing.id))
        .returning();

      return {
        id: accepted!.id,
        status: 'accepted',
        direction: 'incoming',
        createdAt: accepted!.createdAt.toISOString(),
        user: target,
      };
    }
    throw new AppError('Friend request already sent', 409, 'REQUEST_ALREADY_SENT');
  }

  const [created] = await db
    .insert(friendships)
    .values({
      requesterId: userId,
      addresseeId: target.id,
      status: 'pending',
    })
    .returning();

  if (!created) {
    throw new AppError('Failed to send friend request', 500, 'FRIEND_REQUEST_FAILED');
  }

  const [requester] = await db
    .select({ displayName: profiles.displayName })
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1);

  void createNotification({
    userId: target.id,
    actorId: userId,
    type: 'friend_request',
    title: 'New Friend Request',
    body: `${requester?.displayName ?? 'Someone'} sent you a friend request.`,
    metadata: { friendshipId: created.id },
  });

  return {
    id: created.id,
    status: 'pending',
    direction: 'outgoing',
    createdAt: created.createdAt.toISOString(),
    user: target,
  };
}

export async function acceptFriendRequest(
  friendshipId: string,
  userId: string,
): Promise<FriendshipItem> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(friendships)
    .where(eq(friendships.id, friendshipId))
    .limit(1);

  if (!existing) {
    throw new AppError('Friend request not found', 404, 'REQUEST_NOT_FOUND');
  }
  if (existing.addresseeId !== userId || existing.status !== 'pending') {
    throw new AppError('You cannot accept this friend request', 403, 'FORBIDDEN');
  }

  const [updated] = await db
    .update(friendships)
    .set({ status: 'accepted', updatedAt: new Date() })
    .where(eq(friendships.id, friendshipId))
    .returning();

  const [other] = await db
    .select({
      id: profiles.id,
      username: profiles.username,
      displayName: profiles.displayName,
      avatarUrl: profiles.avatarUrl,
      status: profiles.status,
      customStatus: profiles.customStatus,
    })
    .from(profiles)
    .where(eq(profiles.id, existing.requesterId))
    .limit(1);

  const [accepter] = await db
    .select({ displayName: profiles.displayName })
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1);

  void createNotification({
    userId: existing.requesterId,
    actorId: userId,
    type: 'friend_accepted',
    title: 'Friend Request Accepted',
    body: `${accepter?.displayName ?? 'Someone'} accepted your friend request.`,
    metadata: { friendshipId: existing.id },
  });

  return {
    id: updated!.id,
    status: 'accepted',
    direction: 'incoming',
    createdAt: updated!.createdAt.toISOString(),
    user: other!,
  };
}

export async function removeFriendship(friendshipId: string, userId: string): Promise<void> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(friendships)
    .where(eq(friendships.id, friendshipId))
    .limit(1);

  if (!existing) return;
  if (existing.requesterId !== userId && existing.addresseeId !== userId) {
    throw new AppError('Forbidden', 403, 'FORBIDDEN');
  }

  await db.delete(friendships).where(eq(friendships.id, friendshipId));
}

export async function blockUser(userId: string, targetUserId: string): Promise<void> {
  if (userId === targetUserId) {
    throw new AppError('You cannot block yourself', 400, 'CANNOT_BLOCK_SELF');
  }

  const db = getDb();
  await db.transaction(async (tx) => {
    await tx
      .delete(friendships)
      .where(
        or(
          and(eq(friendships.requesterId, userId), eq(friendships.addresseeId, targetUserId)),
          and(eq(friendships.requesterId, targetUserId), eq(friendships.addresseeId, userId)),
        ),
      );

    await tx.insert(friendships).values({
      requesterId: userId,
      addresseeId: targetUserId,
      status: 'blocked',
    });
  });
}
