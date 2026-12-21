import { and, desc, eq, gt, ilike, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm';
import {
  PERMISSIONS,
  hasPermission,
  type ChannelUnreadSummary,
  type EditMessageInput,
  type MessageAttachmentItem,
  type MessageAuthor,
  type MessageHistoryPage,
  type MessageHistoryQuery,
  type MessageItem,
  type MessageReactionSummary,
  type MessageReplySnippet,
  type SearchMessagesQuery,
  type SendMessageInput,
} from '@aether/shared';
import { getDb } from '../../db/index.js';
import {
  channelPermissionOverrides,
  channelReadStates,
  channels,
  messageAttachments,
  messages,
  profiles,
  reactions,
  serverBans,
  serverMembers,
} from '../../db/schema/index.js';
import {
  computeChannelPermissions,
  getServerMemberContext,
  requireChannelPermission,
} from '../../lib/permissions.js';
import { createSignedAttachmentUrl } from '../../lib/storage.js';
import { AppError } from '../../middleware/error-handler.js';
import {
  emitChannelMessage,
  emitChannelUnreadIncrement,
  emitMessageDeleted,
  emitMessageUpdated,
  emitReactionUpdate,
} from '../../socket/bus.js';
import { requireConversationMember } from '../dms/dms.service.js';
import { detectVulgarLanguage } from '../moderation/moderation.service.js';
import { createNotification } from '../notifications/notifications.service.js';

export async function hydrateMessages(
  rows: Array<typeof messages.$inferSelect>,
  viewerUserId: string,
): Promise<MessageItem[]> {
  if (rows.length === 0) return [];
  const db = getDb();

  const messageIds = rows.map((r) => r.id);
  const replyIds = Array.from(
    new Set(rows.map((r) => r.replyToId).filter((id): id is string => Boolean(id))),
  );
  const directAuthorIds = rows
    .map((r) => r.authorId)
    .filter((id): id is string => Boolean(id));

  const [replyRows, attachmentRows, reactionRows] = await Promise.all([
    replyIds.length > 0
      ? db.select().from(messages).where(inArray(messages.id, replyIds))
      : Promise.resolve([]),
    db
      .select()
      .from(messageAttachments)
      .where(inArray(messageAttachments.messageId, messageIds)),
    db.select().from(reactions).where(inArray(reactions.messageId, messageIds)),
  ]);

  const allAuthorIds = Array.from(
    new Set([
      ...directAuthorIds,
      ...replyRows.map((r) => r.authorId).filter((id): id is string => Boolean(id)),
    ]),
  );

  const authorRows =
    allAuthorIds.length > 0
      ? await db
          .select({
            id: profiles.id,
            username: profiles.username,
            displayName: profiles.displayName,
            avatarUrl: profiles.avatarUrl,
            status: profiles.status,
          })
          .from(profiles)
          .where(inArray(profiles.id, allAuthorIds))
      : [];

  const authorMap = new Map<string, MessageAuthor>(authorRows.map((a) => [a.id, a]));
  const replyMap = new Map(replyRows.map((r) => [r.id, r]));

  const attachmentsByMsg = new Map<string, MessageAttachmentItem[]>();
  for (const att of attachmentRows) {
    const list = attachmentsByMsg.get(att.messageId) ?? [];
    list.push({
      id: att.id,
      fileName: att.fileName,
      fileUrl: att.fileUrl,
      mimeType: att.mimeType,
      sizeBytes: att.sizeBytes,
      width: att.width,
      height: att.height,
    });
    attachmentsByMsg.set(att.messageId, list);
  }

  const reactionsByMsg = new Map<string, Map<string, { count: number; reactedByMe: boolean }>>();
  for (const r of reactionRows) {
    const msgMap = reactionsByMsg.get(r.messageId) ?? new Map();
    const current = msgMap.get(r.emoji) ?? { count: 0, reactedByMe: false };
    current.count += 1;
    if (r.userId === viewerUserId) current.reactedByMe = true;
    msgMap.set(r.emoji, current);
    reactionsByMsg.set(r.messageId, msgMap);
  }

  return rows.map((row) => {
    const replyParent = row.replyToId ? replyMap.get(row.replyToId) : undefined;
    const replyTo: MessageReplySnippet | null = replyParent
      ? {
          id: replyParent.id,
          content: replyParent.deletedAt ? '' : replyParent.content,
          deletedAt: replyParent.deletedAt ? replyParent.deletedAt.toISOString() : null,
          author: replyParent.authorId ? (authorMap.get(replyParent.authorId) ?? null) : null,
        }
      : null;

    const reactionSummaryMap = reactionsByMsg.get(row.id);
    const reactionSummaries: MessageReactionSummary[] = reactionSummaryMap
      ? Array.from(reactionSummaryMap.entries()).map(([emoji, info]) => ({
          emoji,
          count: info.count,
          reactedByMe: info.reactedByMe,
        }))
      : [];

    return {
      id: row.id,
      channelId: row.channelId,
      conversationId: row.conversationId,
      authorId: row.authorId,
      replyToId: row.replyToId,
      content: row.deletedAt ? '' : row.content,
      isEdited: row.isEdited,
      isPinned: row.isPinned,
      deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      author: row.authorId ? (authorMap.get(row.authorId) ?? null) : null,
      replyTo,
      attachments: attachmentsByMsg.get(row.id) ?? [],
      reactions: reactionSummaries,
    };
  });
}

export async function listChannelMessages(
  channelId: string,
  userId: string,
  query: MessageHistoryQuery,
): Promise<MessageHistoryPage> {
  await requireChannelPermission(channelId, userId, PERMISSIONS.VIEW_CHANNEL);
  const db = getDb();

  let cursorFilter = undefined;
  if (query.before) {
    const [cursorMsg] = await db
      .select({ id: messages.id, createdAt: messages.createdAt })
      .from(messages)
      .where(and(eq(messages.id, query.before), eq(messages.channelId, channelId)))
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
        eq(messages.channelId, channelId),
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

export async function listPinnedChannelMessages(
  channelId: string,
  userId: string,
): Promise<MessageItem[]> {
  await requireChannelPermission(channelId, userId, PERMISSIONS.VIEW_CHANNEL);
  const db = getDb();

  const rows = await db
    .select()
    .from(messages)
    .where(
      and(
        eq(messages.channelId, channelId),
        eq(messages.isPinned, true),
        isNull(messages.deletedAt),
      ),
    )
    .orderBy(desc(messages.createdAt))
    .limit(50);

  return hydrateMessages(rows, userId);
}

export async function sendChannelMessage(
  channelId: string,
  userId: string,
  input: SendMessageInput,
): Promise<MessageItem> {
  const db = getDb();

  // Check ban status first so banned users always receive USER_BANNED
  const [targetChannel] = await db
    .select({ id: channels.id, serverId: channels.serverId })
    .from(channels)
    .where(eq(channels.id, channelId))
    .limit(1);

  if (!targetChannel) {
    throw new AppError('Channel not found', 404, 'CHANNEL_NOT_FOUND');
  }

  const [existingBan] = await db
    .select({ id: serverBans.id })
    .from(serverBans)
    .where(
      and(
        eq(serverBans.serverId, targetChannel.serverId),
        eq(serverBans.userId, userId),
      ),
    )
    .limit(1);

  if (existingBan) {
    throw new AppError('You are banned from this server.', 403, 'USER_BANNED');
  }

  const { channel, channelPermissions } = await requireChannelPermission(
    channelId,
    userId,
    PERMISSIONS.SEND_MESSAGES,
  );

  // Automatic vulgar-language / trash-talk moderation (server channels only, never DMs)
  const moderation = detectVulgarLanguage(input.content);
  if (moderation.isVulgar) {
    await db.transaction(async (tx) => {
      await tx
        .insert(serverBans)
        .values({
          serverId: channel.serverId,
          userId,
          bannedBy: null,
          reason: `Auto-banned for prohibited language${moderation.matchedWord ? ` (${moderation.matchedWord})` : ''}`,
        })
        .onConflictDoNothing({
          target: [serverBans.serverId, serverBans.userId],
        });

      await tx
        .delete(serverMembers)
        .where(
          and(
            eq(serverMembers.serverId, channel.serverId),
            eq(serverMembers.userId, userId),
          ),
        );
    });

    throw new AppError(
      'You have been automatically banned from this server for using prohibited language.',
      403,
      'AUTO_BANNED',
    );
  }

  // Enforce slowmode unless user is moderator/admin
  if (
    channel.slowmodeSeconds > 0 &&
    !hasPermission(channelPermissions, PERMISSIONS.MANAGE_MESSAGES) &&
    !hasPermission(channelPermissions, PERMISSIONS.MANAGE_CHANNELS)
  ) {
    const [latest] = await db
      .select({ createdAt: messages.createdAt })
      .from(messages)
      .where(and(eq(messages.channelId, channelId), eq(messages.authorId, userId)))
      .orderBy(desc(messages.createdAt))
      .limit(1);

    if (latest) {
      const elapsedSeconds = (Date.now() - latest.createdAt.getTime()) / 1000;
      const remaining = Math.ceil(channel.slowmodeSeconds - elapsedSeconds);
      if (remaining > 0) {
        throw new AppError(
          `Slowmode is enabled. Please wait ${remaining}s before sending another message.`,
          429,
          'SLOWMODE_ACTIVE',
        );
      }
    }
  }

  let replyAuthorId: string | null = null;
  if (input.replyToId) {
    const [parent] = await db
      .select({ id: messages.id, authorId: messages.authorId })
      .from(messages)
      .where(and(eq(messages.id, input.replyToId), eq(messages.channelId, channelId)))
      .limit(1);

    if (!parent) {
      throw new AppError('Referenced reply message was not found in this channel', 400, 'INVALID_REPLY_TARGET');
    }
    replyAuthorId = parent.authorId;
  }

  const created = await db.transaction(async (tx) => {
    const [msg] = await tx
      .insert(messages)
      .values({
        channelId,
        authorId: userId,
        replyToId: input.replyToId ?? null,
        content: input.content.trim(),
      })
      .returning();

    if (!msg) {
      throw new AppError('Failed to send message', 500, 'MESSAGE_SEND_FAILED');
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
      .insert(channelReadStates)
      .values({
        channelId,
        userId,
        lastReadMessageId: msg.id,
        lastReadAt: msg.createdAt,
      })
      .onConflictDoUpdate({
        target: [channelReadStates.channelId, channelReadStates.userId],
        set: {
          lastReadMessageId: msg.id,
          lastReadAt: msg.createdAt,
        },
      });

    return msg;
  });

  const [hydrated] = await hydrateMessages([created], userId);
  if (!hydrated) {
    throw new AppError('Failed to hydrate message', 500, 'MESSAGE_HYDRATE_FAILED');
  }

  emitChannelMessage(channelId, hydrated);
  emitChannelUnreadIncrement(channel.serverId, { channelId, authorId: userId });

  if (replyAuthorId && replyAuthorId !== userId) {
    void createNotification({
      userId: replyAuthorId,
      actorId: userId,
      type: 'reply',
      title: `${hydrated.author?.displayName ?? 'Someone'} replied in #${channel.name}`,
      body: (hydrated.content || 'Sent an attachment').slice(0, 120),
      metadata: { serverId: channel.serverId, channelId, messageId: hydrated.id },
    });
  }

  return hydrated;
}

export async function editChannelMessage(
  messageId: string,
  userId: string,
  input: EditMessageInput,
): Promise<MessageItem> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(messages)
    .where(eq(messages.id, messageId))
    .limit(1);

  if (!existing || existing.deletedAt) {
    throw new AppError('Message not found', 404, 'MESSAGE_NOT_FOUND');
  }

  if (existing.channelId) {
    await requireChannelPermission(existing.channelId, userId, PERMISSIONS.VIEW_CHANNEL);
  } else if (existing.conversationId) {
    await requireConversationMember(existing.conversationId, userId);
  }

  if (existing.authorId !== userId) {
    throw new AppError('You can only edit your own messages', 403, 'FORBIDDEN');
  }

  const [updated] = await db
    .update(messages)
    .set({
      content: input.content.trim(),
      isEdited: true,
      updatedAt: new Date(),
    })
    .where(eq(messages.id, messageId))
    .returning();

  if (!updated) {
    throw new AppError('Message not found', 404, 'MESSAGE_NOT_FOUND');
  }

  const [hydrated] = await hydrateMessages([updated], userId);
  if (!hydrated) {
    throw new AppError('Failed to hydrate message', 500, 'MESSAGE_HYDRATE_FAILED');
  }

  if (updated.channelId) {
    emitMessageUpdated(`channel:${updated.channelId}`, hydrated);
  } else if (updated.conversationId) {
    emitMessageUpdated(`dm:${updated.conversationId}`, hydrated);
  }

  return hydrated;
}

export async function deleteChannelMessage(messageId: string, userId: string): Promise<void> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(messages)
    .where(eq(messages.id, messageId))
    .limit(1);

  if (!existing || existing.deletedAt) {
    throw new AppError('Message not found', 404, 'MESSAGE_NOT_FOUND');
  }

  let canManageMessages = false;
  if (existing.channelId) {
    const access = await requireChannelPermission(
      existing.channelId,
      userId,
      PERMISSIONS.VIEW_CHANNEL,
    );
    canManageMessages = hasPermission(access.channelPermissions, PERMISSIONS.MANAGE_MESSAGES);
  } else if (existing.conversationId) {
    await requireConversationMember(existing.conversationId, userId);
  }

  if (existing.authorId !== userId && !canManageMessages) {
    throw new AppError('You do not have permission to delete this message', 403, 'FORBIDDEN');
  }

  await db
    .update(messages)
    .set({
      deletedAt: new Date(),
      content: '',
      updatedAt: new Date(),
    })
    .where(eq(messages.id, messageId));

  if (existing.channelId) {
    emitMessageDeleted(`channel:${existing.channelId}`, {
      messageId,
      channelId: existing.channelId,
      conversationId: null,
    });
  } else if (existing.conversationId) {
    emitMessageDeleted(`dm:${existing.conversationId}`, {
      messageId,
      channelId: null,
      conversationId: existing.conversationId,
    });
  }
}

export async function toggleMessageReaction(
  messageId: string,
  userId: string,
  emoji: string,
): Promise<MessageReactionSummary[]> {
  const db = getDb();
  const [msg] = await db
    .select()
    .from(messages)
    .where(eq(messages.id, messageId))
    .limit(1);

  if (!msg || msg.deletedAt) {
    throw new AppError('Message not found', 404, 'MESSAGE_NOT_FOUND');
  }

  if (msg.channelId) {
    await requireChannelPermission(msg.channelId, userId, PERMISSIONS.ADD_REACTIONS);
  } else if (msg.conversationId) {
    await requireConversationMember(msg.conversationId, userId);
  }

  const normalizedEmoji = emoji.trim();
  const [existing] = await db
    .select({ id: reactions.id })
    .from(reactions)
    .where(
      and(
        eq(reactions.messageId, messageId),
        eq(reactions.userId, userId),
        eq(reactions.emoji, normalizedEmoji),
      ),
    )
    .limit(1);

  if (existing) {
    await db.delete(reactions).where(eq(reactions.id, existing.id));
  } else {
    await db.insert(reactions).values({
      messageId,
      userId,
      emoji: normalizedEmoji,
    });
  }

  const allReactions = await db
    .select()
    .from(reactions)
    .where(eq(reactions.messageId, messageId));

  const counts = new Map<string, { count: number; reactedByMe: boolean }>();
  for (const r of allReactions) {
    const entry = counts.get(r.emoji) ?? { count: 0, reactedByMe: false };
    entry.count += 1;
    if (r.userId === userId) entry.reactedByMe = true;
    counts.set(r.emoji, entry);
  }

  const summaries: MessageReactionSummary[] = Array.from(counts.entries()).map(([em, info]) => ({
    emoji: em,
    count: info.count,
    reactedByMe: info.reactedByMe,
  }));

  const room = msg.channelId ? `channel:${msg.channelId}` : `dm:${msg.conversationId}`;
  emitReactionUpdate(room, {
    messageId,
    channelId: msg.channelId,
    conversationId: msg.conversationId,
    reactions: summaries,
  });

  return summaries;
}

export async function getAuthorizedAttachmentUrl(
  attachmentId: string,
  userId: string,
): Promise<string> {
  const db = getDb();
  const [att] = await db
    .select({
      storagePath: messageAttachments.storagePath,
      channelId: messages.channelId,
      conversationId: messages.conversationId,
    })
    .from(messageAttachments)
    .innerJoin(messages, eq(messageAttachments.messageId, messages.id))
    .where(eq(messageAttachments.id, attachmentId))
    .limit(1);

  if (!att) {
    throw new AppError('Attachment not found', 404, 'ATTACHMENT_NOT_FOUND');
  }

  if (att.channelId) {
    await requireChannelPermission(att.channelId, userId, PERMISSIONS.VIEW_CHANNEL);
  } else if (att.conversationId) {
    await requireConversationMember(att.conversationId, userId);
  }

  return createSignedAttachmentUrl(att.storagePath);
}

export async function togglePinMessage(messageId: string, userId: string): Promise<MessageItem> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(messages)
    .where(eq(messages.id, messageId))
    .limit(1);

  if (!existing || existing.deletedAt || !existing.channelId) {
    throw new AppError('Message not found', 404, 'MESSAGE_NOT_FOUND');
  }

  await requireChannelPermission(existing.channelId, userId, PERMISSIONS.MANAGE_MESSAGES);

  const [updated] = await db
    .update(messages)
    .set({
      isPinned: !existing.isPinned,
      updatedAt: new Date(),
    })
    .where(eq(messages.id, messageId))
    .returning();

  if (!updated) {
    throw new AppError('Message not found', 404, 'MESSAGE_NOT_FOUND');
  }

  const [hydrated] = await hydrateMessages([updated], userId);
  if (!hydrated) {
    throw new AppError('Failed to hydrate message', 500, 'MESSAGE_HYDRATE_FAILED');
  }

  emitMessageUpdated(`channel:${existing.channelId}`, hydrated);
  return hydrated;
}

export async function markChannelRead(
  channelId: string,
  userId: string,
  lastReadMessageId?: string | null,
): Promise<void> {
  await requireChannelPermission(channelId, userId, PERMISSIONS.VIEW_CHANNEL);
  const db = getDb();

  await db
    .insert(channelReadStates)
    .values({
      channelId,
      userId,
      lastReadMessageId: lastReadMessageId ?? null,
      lastReadAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [channelReadStates.channelId, channelReadStates.userId],
      set: {
        ...(lastReadMessageId ? { lastReadMessageId } : {}),
        lastReadAt: new Date(),
      },
    });
}

export async function getServerUnreadCounts(
  serverId: string,
  userId: string,
): Promise<ChannelUnreadSummary[]> {
  const ctx = await getServerMemberContext(serverId, userId);
  const db = getDb();

  const serverChannels = await db
    .select()
    .from(channels)
    .where(eq(channels.serverId, serverId));

  if (serverChannels.length === 0) return [];

  const channelIds = serverChannels.map((c) => c.id);
  const [overrides, readStates] = await Promise.all([
    db
      .select()
      .from(channelPermissionOverrides)
      .where(inArray(channelPermissionOverrides.channelId, channelIds)),
    db
      .select()
      .from(channelReadStates)
      .where(
        and(
          inArray(channelReadStates.channelId, channelIds),
          eq(channelReadStates.userId, userId),
        ),
      ),
  ]);

  const visibleChannelIds = serverChannels
    .filter((ch) =>
      hasPermission(computeChannelPermissions(ctx, ch, overrides), PERMISSIONS.VIEW_CHANNEL),
    )
    .map((ch) => ch.id);

  if (visibleChannelIds.length === 0) return [];

  const readStateMap = new Map(readStates.map((rs) => [rs.channelId, rs.lastReadAt]));

  const results: ChannelUnreadSummary[] = await Promise.all(
    visibleChannelIds.map(async (chId) => {
      const since = readStateMap.get(chId) ?? ctx.member.joinedAt;
      const [row] = await db
        .select({ total: sql<number>`count(*)::int` })
        .from(messages)
        .where(
          and(
            eq(messages.channelId, chId),
            isNull(messages.deletedAt),
            gt(messages.createdAt, since),
            or(isNull(messages.authorId), ne(messages.authorId, userId)),
          ),
        );

      return {
        channelId: chId,
        unreadCount: Number(row?.total ?? 0),
      };
    }),
  );

  return results;
}

export async function searchServerMessages(
  serverId: string,
  userId: string,
  query: SearchMessagesQuery,
): Promise<MessageItem[]> {
  const ctx = await getServerMemberContext(serverId, userId);
  const db = getDb();

  const serverChannels = await db
    .select()
    .from(channels)
    .where(eq(channels.serverId, serverId));

  if (serverChannels.length === 0) return [];

  const allIds = serverChannels.map((c) => c.id);
  const overrides = await db
    .select()
    .from(channelPermissionOverrides)
    .where(inArray(channelPermissionOverrides.channelId, allIds));

  const visibleIds = serverChannels
    .filter((ch) =>
      hasPermission(computeChannelPermissions(ctx, ch, overrides), PERMISSIONS.VIEW_CHANNEL),
    )
    .map((ch) => ch.id);

  if (visibleIds.length === 0) return [];

  let targetChannelIds = visibleIds;
  if (query.channelId) {
    if (!visibleIds.includes(query.channelId)) {
      throw new AppError('You cannot search messages in that channel', 403, 'CHANNEL_FORBIDDEN');
    }
    targetChannelIds = [query.channelId];
  }

  const rows = await db
    .select()
    .from(messages)
    .where(
      and(
        inArray(messages.channelId, targetChannelIds),
        isNull(messages.deletedAt),
        ilike(messages.content, `%${query.q.trim()}%`),
      ),
    )
    .orderBy(desc(messages.createdAt))
    .limit(query.limit ?? 25);

  return hydrateMessages(rows, userId);
}
