import { and, desc, eq, gt, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm';
import type {
  CreateGroupDmInput,
  DirectConversationItem,
  MessageAuthor,
  MessageHistoryPage,
  MessageHistoryQuery,
  MessageItem,
  SendMessageInput,
} from '@aether/shared';
import { getDb } from '../../db/index.js';
import {
  directConversationMembers,
  directConversations,
  friendships,
  messageAttachments,
  messages,
  profiles,
} from '../../db/schema/index.js';
import { AppError } from '../../middleware/error-handler.js';
import { emitDmMessage } from '../../socket/bus.js';
import { hydrateMessages } from '../messages/messages.service.js';
import { createNotification } from '../notifications/notifications.service.js';

export async function requireConversationMember(conversationId: string, userId: string) {
  const db = getDb();
  const [conv] = await db
    .select()
    .from(directConversations)
    .where(eq(directConversations.id, conversationId))
    .limit(1);

  if (!conv) {
    throw new AppError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND');
  }

  const [membership] = await db
    .select()
    .from(directConversationMembers)
    .where(
      and(
        eq(directConversationMembers.conversationId, conversationId),
        eq(directConversationMembers.userId, userId),
      ),
    )
    .limit(1);

  if (!membership) {
    throw new AppError('You are not a member of this conversation', 403, 'CONVERSATION_FORBIDDEN');
  }

  return { conv, membership };
}

async function mapConversations(
  convs: Array<typeof directConversations.$inferSelect>,
  userId: string,
): Promise<DirectConversationItem[]> {
  if (convs.length === 0) return [];
  const db = getDb();
  const convIds = convs.map((c) => c.id);

  const memberLinks = await db
    .select({
      conversationId: directConversationMembers.conversationId,
      userId: directConversationMembers.userId,
      lastReadAt: directConversationMembers.lastReadAt,
      joinedAt: directConversationMembers.joinedAt,
      profile: {
        id: profiles.id,
        username: profiles.username,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
        status: profiles.status,
      },
    })
    .from(directConversationMembers)
    .innerJoin(profiles, eq(directConversationMembers.userId, profiles.id))
    .where(inArray(directConversationMembers.conversationId, convIds));

  const membersByConv = new Map<string, MessageAuthor[]>();
  const myReadMap = new Map<string, Date>();

  for (const row of memberLinks) {
    const list = membersByConv.get(row.conversationId) ?? [];
    list.push(row.profile);
    membersByConv.set(row.conversationId, list);
    if (row.userId === userId) {
      myReadMap.set(row.conversationId, row.lastReadAt ?? row.joinedAt);
    }
  }

  const unreadResults = await Promise.all(
    convs.map(async (c) => {
      const since = myReadMap.get(c.id) ?? c.createdAt;
      const [row] = await db
        .select({ total: sql<number>`count(*)::int` })
        .from(messages)
        .where(
          and(
            eq(messages.conversationId, c.id),
            isNull(messages.deletedAt),
            gt(messages.createdAt, since),
            or(isNull(messages.authorId), ne(messages.authorId, userId)),
          ),
        );
      return [c.id, Number(row?.total ?? 0)] as const;
    }),
  );

  const unreadMap = new Map(unreadResults);

  return convs.map((c) => ({
    id: c.id,
    type: c.type,
    name: c.name,
    iconUrl: c.iconUrl,
    ownerId: c.ownerId,
    lastMessageAt: c.lastMessageAt ? c.lastMessageAt.toISOString() : null,
    unreadCount: unreadMap.get(c.id) ?? 0,
    members: membersByConv.get(c.id) ?? [],
  }));
}

export async function listUserConversations(userId: string): Promise<DirectConversationItem[]> {
  const db = getDb();
  const rows = await db
    .select({ conv: directConversations })
    .from(directConversationMembers)
    .innerJoin(
      directConversations,
      eq(directConversationMembers.conversationId, directConversations.id),
    )
    .where(eq(directConversationMembers.userId, userId))
    .orderBy(desc(directConversations.lastMessageAt), desc(directConversations.createdAt));

  return mapConversations(
    rows.map((r) => r.conv),
    userId,
  );
}

export async function getOrCreateDm(
  userId: string,
  recipientId: string,
): Promise<DirectConversationItem> {
  if (userId === recipientId) {
    throw new AppError('You cannot start a direct message with yourself', 400, 'INVALID_RECIPIENT');
  }

  const db = getDb();
  const [recipient] = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(eq(profiles.id, recipientId))
    .limit(1);

  if (!recipient) {
    throw new AppError('Recipient user not found', 404, 'USER_NOT_FOUND');
  }

  // Check if either user has blocked the other
  const [blocked] = await db
    .select({ id: friendships.id })
    .from(friendships)
    .where(
      and(
        eq(friendships.status, 'blocked'),
        or(
          and(eq(friendships.requesterId, userId), eq(friendships.addresseeId, recipientId)),
          and(eq(friendships.requesterId, recipientId), eq(friendships.addresseeId, userId)),
        ),
      ),
    )
    .limit(1);

  if (blocked) {
    throw new AppError('Cannot message a blocked user', 403, 'USER_BLOCKED');
  }

  // Find existing 1:1 DM shared by both users
  const userConvs = await db
    .select({ conversationId: directConversationMembers.conversationId })
    .from(directConversationMembers)
    .innerJoin(
      directConversations,
      eq(directConversationMembers.conversationId, directConversations.id),
    )
    .where(
      and(
        eq(directConversationMembers.userId, userId),
        eq(directConversations.type, 'dm'),
      ),
    );

  if (userConvs.length > 0) {
    const convIds = userConvs.map((c) => c.conversationId);
    const [match] = await db
      .select({ conversationId: directConversationMembers.conversationId })
      .from(directConversationMembers)
      .where(
        and(
          inArray(directConversationMembers.conversationId, convIds),
          eq(directConversationMembers.userId, recipientId),
        ),
      )
      .limit(1);

    if (match) {
      const [conv] = await db
        .select()
        .from(directConversations)
        .where(eq(directConversations.id, match.conversationId))
        .limit(1);
      if (conv) {
        const mapped = await mapConversations([conv], userId);
        return mapped[0]!;
      }
    }
  }

  const createdConv = await db.transaction(async (tx) => {
    const [conv] = await tx
      .insert(directConversations)
      .values({ type: 'dm', ownerId: userId })
      .returning();

    if (!conv) {
      throw new AppError('Failed to create DM conversation', 500, 'DM_CREATE_FAILED');
    }

    await tx.insert(directConversationMembers).values([
      { conversationId: conv.id, userId, lastReadAt: new Date() },
      { conversationId: conv.id, userId: recipientId },
    ]);

    return conv;
  });

  const mapped = await mapConversations([createdConv], userId);
  return mapped[0]!;
}

export async function createGroupDm(
  ownerId: string,
  input: CreateGroupDmInput,
): Promise<DirectConversationItem> {
  const db = getDb();
  const uniqueMembers = Array.from(new Set([ownerId, ...input.memberIds]));
  if (uniqueMembers.length < 2) {
    throw new AppError('Group DM requires at least 2 participants', 400, 'INVALID_GROUP_DM');
  }

  const validProfiles = await db
    .select({ id: profiles.id, displayName: profiles.displayName })
    .from(profiles)
    .where(inArray(profiles.id, uniqueMembers));

  if (validProfiles.length !== uniqueMembers.length) {
    throw new AppError('One or more selected users were not found', 404, 'USER_NOT_FOUND');
  }

  const defaultName =
    input.name?.trim() ||
    validProfiles
      .filter((p) => p.id !== ownerId)
      .map((p) => p.displayName)
      .slice(0, 3)
      .join(', ');

  const createdConv = await db.transaction(async (tx) => {
    const [conv] = await tx
      .insert(directConversations)
      .values({
        type: 'group_dm',
        name: defaultName.slice(0, 60),
        ownerId,
      })
      .returning();

    if (!conv) {
      throw new AppError('Failed to create group DM', 500, 'GROUP_DM_CREATE_FAILED');
    }

    await tx.insert(directConversationMembers).values(
      uniqueMembers.map((uid) => ({
        conversationId: conv.id,
        userId: uid,
        ...(uid === ownerId ? { lastReadAt: new Date() } : {}),
      })),
    );

    return conv;
  });

  const mapped = await mapConversations([createdConv], ownerId);
  return mapped[0]!;
}

export async function listDmMessages(
  conversationId: string,
  userId: string,
  query: MessageHistoryQuery,
): Promise<MessageHistoryPage> {
  await requireConversationMember(conversationId, userId);
  const db = getDb();

  let cursorFilter = undefined;
  if (query.before) {
    const [cursorMsg] = await db
      .select({ id: messages.id, createdAt: messages.createdAt })
      .from(messages)
      .where(and(eq(messages.id, query.before), eq(messages.conversationId, conversationId)))
      .limit(1);

    if (cursorMsg) {
      cursorFilter = or(
        lt(messages.createdAt, cursorMsg.createdAt),
        and(eq(messages.createdAt, cursorMsg.createdAt), lt(messages.id, cursorMsg.id)),
      );
    }
  }

  const limit = query.limit ?? 50;
  const rows = await db
    .select()
    .from(messages)
    .where(
      and(
        eq(messages.conversationId, conversationId),
        isNull(messages.deletedAt),
        cursorFilter,
      ),
    )
    .orderBy(desc(messages.createdAt), desc(messages.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const sliced = hasMore ? rows.slice(0, limit) : rows;
  const chronological = [...sliced].reverse();
  const hydrated = await hydrateMessages(chronological, userId);

  return {
    messages: hydrated,
    hasMore,
    nextCursor: hasMore && hydrated[0] ? hydrated[0].id : null,
  };
}

export async function sendDmMessage(
  conversationId: string,
  userId: string,
  input: SendMessageInput,
): Promise<MessageItem> {
  const { conv } = await requireConversationMember(conversationId, userId);
  const db = getDb();

  if (input.replyToId) {
    const [parent] = await db
      .select({ id: messages.id })
      .from(messages)
      .where(and(eq(messages.id, input.replyToId), eq(messages.conversationId, conversationId)))
      .limit(1);
    if (!parent) {
      throw new AppError('Referenced reply message not found', 400, 'INVALID_REPLY_TARGET');
    }
  }

  const created = await db.transaction(async (tx) => {
    const [msg] = await tx
      .insert(messages)
      .values({
        conversationId,
        authorId: userId,
        replyToId: input.replyToId ?? null,
        content: input.content.trim(),
      })
      .returning();

    if (!msg) {
      throw new AppError('Failed to send direct message', 500, 'DM_SEND_FAILED');
    }

    if (input.attachments && input.attachments.length > 0) {
      await tx.insert(messageAttachments).values(
        input.attachments.map((att) => ({
          messageId: msg.id,
          fileName: att.fileName,
          fileUrl: att.fileUrl,
          storagePath: att.storagePath,
          mimeType: att.mimeType,
          sizeBytes: att.sizeBytes,
        })),
      );
    }

    await tx
      .update(directConversations)
      .set({ lastMessageAt: msg.createdAt, updatedAt: msg.createdAt })
      .where(eq(directConversations.id, conversationId));

    await tx
      .update(directConversationMembers)
      .set({ lastReadAt: msg.createdAt })
      .where(
        and(
          eq(directConversationMembers.conversationId, conversationId),
          eq(directConversationMembers.userId, userId),
        ),
      );

    return msg;
  });

  const [hydrated] = await hydrateMessages([created], userId);
  if (!hydrated) {
    throw new AppError('Failed to hydrate message', 500, 'MESSAGE_HYDRATE_FAILED');
  }

  const members = await db
    .select({ userId: directConversationMembers.userId })
    .from(directConversationMembers)
    .where(eq(directConversationMembers.conversationId, conversationId));

  const memberIds = members.map((m) => m.userId);
  emitDmMessage(conversationId, memberIds, hydrated);

  // Notify other participants
  const senderName = hydrated.author?.displayName ?? 'Someone';
  const preview = hydrated.content || 'Sent an attachment';
  for (const uid of memberIds) {
    if (uid === userId) continue;
    void createNotification({
      userId: uid,
      actorId: userId,
      type: 'dm',
      title: conv.type === 'group_dm' && conv.name ? `${senderName} in ${conv.name}` : senderName,
      body: preview.slice(0, 120),
      metadata: { conversationId, messageId: hydrated.id },
    });
  }

  return hydrated;
}

export async function markDmRead(conversationId: string, userId: string): Promise<void> {
  await requireConversationMember(conversationId, userId);
  const db = getDb();
  await db
    .update(directConversationMembers)
    .set({ lastReadAt: new Date() })
    .where(
      and(
        eq(directConversationMembers.conversationId, conversationId),
        eq(directConversationMembers.userId, userId),
      ),
    );
}

export async function leaveGroupDm(conversationId: string, userId: string): Promise<void> {
  const { conv } = await requireConversationMember(conversationId, userId);
  if (conv.type !== 'group_dm') {
    throw new AppError('You cannot leave a 1-to-1 direct message', 400, 'CANNOT_LEAVE_DM');
  }
  const db = getDb();
  await db
    .delete(directConversationMembers)
    .where(
      and(
        eq(directConversationMembers.conversationId, conversationId),
        eq(directConversationMembers.userId, userId),
      ),
    );
}
