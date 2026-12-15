import crypto from 'node:crypto';
import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm';
import {
  DEFAULT_MEMBER_PERMISSIONS,
  PERMISSIONS,
  hasPermission,
  type BanMemberInput,
  type CreateInviteInput,
  type CreateServerInput,
  type InviteItem,
  type InvitePreview,
  type PublicServerSummary,
  type RoleSummary,
  type ServerBanItem,
  type ServerDetail,
  type ServerMemberItem,
  type ServerSummary,
  type UpdateServerInput,
} from '@aether/shared';
import { getDb } from '../../db/index.js';
import {
  channelCategories,
  channelPermissionOverrides,
  channels,
  invites,
  profiles,
  roles,
  serverBans,
  serverMemberRoles,
  serverMembers,
  servers,
} from '../../db/schema/index.js';
import {
  ALL_PERMISSIONS_MASK,
  computeChannelPermissions,
  getServerMemberContext,
  requireServerPermission,
} from '../../lib/permissions.js';
import { AppError } from '../../middleware/error-handler.js';

function mapRole(row: typeof roles.$inferSelect): RoleSummary {
  return {
    id: row.id,
    serverId: row.serverId,
    name: row.name,
    color: row.color,
    position: row.position,
    permissions: row.permissions.toString(),
    isDefault: row.isDefault,
    isHoisted: row.isHoisted,
    isMentionable: row.isMentionable,
  };
}

function generateInviteCode(): string {
  return crypto.randomBytes(6).toString('base64url').slice(0, 8);
}

export async function listUserServers(userId: string): Promise<ServerSummary[]> {
  const db = getDb();

  const memberships = await db
    .select({
      server: servers,
      memberId: serverMembers.id,
    })
    .from(serverMembers)
    .innerJoin(servers, eq(serverMembers.serverId, servers.id))
    .where(eq(serverMembers.userId, userId))
    .orderBy(asc(servers.createdAt));

  if (memberships.length === 0) return [];

  const serverIds = memberships.map((m) => m.server.id);
  const memberIds = memberships.map((m) => m.memberId);

  const [memberCounts, allRoles, assignedRoles, defaultChannels] = await Promise.all([
    db
      .select({
        serverId: serverMembers.serverId,
        total: count(),
      })
      .from(serverMembers)
      .where(inArray(serverMembers.serverId, serverIds))
      .groupBy(serverMembers.serverId),
    db.select().from(roles).where(inArray(roles.serverId, serverIds)),
    db
      .select()
      .from(serverMemberRoles)
      .where(inArray(serverMemberRoles.memberId, memberIds)),
    db
      .select({
        id: channels.id,
        serverId: channels.serverId,
        type: channels.type,
        position: channels.position,
      })
      .from(channels)
      .where(inArray(channels.serverId, serverIds))
      .orderBy(asc(channels.position)),
  ]);

  const countMap = new Map(memberCounts.map((c) => [c.serverId, Number(c.total)]));
  const assignedByMember = new Map<string, Set<string>>();
  for (const link of assignedRoles) {
    const set = assignedByMember.get(link.memberId) ?? new Set<string>();
    set.add(link.roleId);
    assignedByMember.set(link.memberId, set);
  }

  return memberships.map(({ server, memberId }) => {
    const isOwner = server.ownerId === userId;
    const assigned = assignedByMember.get(memberId) ?? new Set<string>();
    const serverRoles = allRoles.filter((r) => r.serverId === server.id);

    const permissions = isOwner
      ? ALL_PERMISSIONS_MASK
      : serverRoles
          .filter((r) => r.isDefault || assigned.has(r.id))
          .reduce((acc, r) => acc | r.permissions, 0n);

    const firstTextChannel = defaultChannels.find(
      (c) => c.serverId === server.id && c.type === 'text',
    );
    const anyChannel = defaultChannels.find((c) => c.serverId === server.id);

    return {
      id: server.id,
      name: server.name,
      description: server.description,
      iconUrl: server.iconUrl,
      bannerUrl: server.bannerUrl,
      ownerId: server.ownerId,
      isPublic: server.isPublic,
      memberCount: countMap.get(server.id) ?? 1,
      isOwner,
      myPermissions: permissions.toString(),
      defaultChannelId: firstTextChannel?.id ?? anyChannel?.id ?? null,
      createdAt: server.createdAt.toISOString(),
      updatedAt: server.updatedAt.toISOString(),
    };
  });
}

export async function listPublicServers(userId: string): Promise<PublicServerSummary[]> {
  const db = getDb();
  const publicServers = await db
    .select()
    .from(servers)
    .where(eq(servers.isPublic, true))
    .orderBy(desc(servers.createdAt))
    .limit(50);

  if (publicServers.length === 0) return [];

  const serverIds = publicServers.map((s) => s.id);
  const [counts, userMemberships] = await Promise.all([
    db
      .select({ serverId: serverMembers.serverId, total: count() })
      .from(serverMembers)
      .where(inArray(serverMembers.serverId, serverIds))
      .groupBy(serverMembers.serverId),
    db
      .select({ serverId: serverMembers.serverId })
      .from(serverMembers)
      .where(and(inArray(serverMembers.serverId, serverIds), eq(serverMembers.userId, userId))),
  ]);

  const countMap = new Map(counts.map((c) => [c.serverId, Number(c.total)]));
  const joinedSet = new Set(userMemberships.map((m) => m.serverId));

  return publicServers.map((s) => ({
    id: s.id,
    name: s.name,
    description: s.description,
    iconUrl: s.iconUrl,
    memberCount: countMap.get(s.id) ?? 0,
    isMember: joinedSet.has(s.id),
  }));
}

export async function getServerDetail(serverId: string, userId: string): Promise<ServerDetail> {
  const ctx = await getServerMemberContext(serverId, userId);
  const db = getDb();

  const [memberCountRows, serverRoles, categories, serverChannels] = await Promise.all([
    db
      .select({ total: count() })
      .from(serverMembers)
      .where(eq(serverMembers.serverId, serverId)),
    db
      .select()
      .from(roles)
      .where(eq(roles.serverId, serverId))
      .orderBy(desc(roles.position), asc(roles.createdAt)),
    db
      .select()
      .from(channelCategories)
      .where(eq(channelCategories.serverId, serverId))
      .orderBy(asc(channelCategories.position)),
    db
      .select()
      .from(channels)
      .where(eq(channels.serverId, serverId))
      .orderBy(asc(channels.position)),
  ]);

  const channelIds = serverChannels.map((c) => c.id);
  const overrides =
    channelIds.length > 0
      ? await db
          .select()
          .from(channelPermissionOverrides)
          .where(inArray(channelPermissionOverrides.channelId, channelIds))
      : [];

  const visibleChannels = serverChannels
    .map((ch) => {
      const perms = computeChannelPermissions(ctx, ch, overrides);
      return { ch, perms };
    })
    .filter(({ perms }) => hasPermission(perms, PERMISSIONS.VIEW_CHANNEL))
    .map(({ ch, perms }) => ({
      id: ch.id,
      serverId: ch.serverId,
      categoryId: ch.categoryId,
      name: ch.name,
      topic: ch.topic,
      type: ch.type,
      isPrivate: ch.isPrivate,
      position: ch.position,
      slowmodeSeconds: ch.slowmodeSeconds,
      myPermissions: perms.toString(),
    }));

  const firstTextChannel = visibleChannels.find((c) => c.type === 'text');

  return {
    id: ctx.server.id,
    name: ctx.server.name,
    description: ctx.server.description,
    iconUrl: ctx.server.iconUrl,
    bannerUrl: ctx.server.bannerUrl,
    ownerId: ctx.server.ownerId,
    isPublic: ctx.server.isPublic,
    memberCount: Number(memberCountRows[0]?.total ?? 1),
    isOwner: ctx.isOwner,
    myPermissions: ctx.permissions.toString(),
    defaultChannelId: firstTextChannel?.id ?? visibleChannels[0]?.id ?? null,
    createdAt: ctx.server.createdAt.toISOString(),
    updatedAt: ctx.server.updatedAt.toISOString(),
    roles: serverRoles.map(mapRole),
    categories: categories.map((cat) => ({
      id: cat.id,
      serverId: cat.serverId,
      name: cat.name,
      position: cat.position,
    })),
    channels: visibleChannels,
  };
}

export async function createServer(
  ownerId: string,
  input: CreateServerInput,
): Promise<ServerDetail> {
  const db = getDb();

  const createdServerId = await db.transaction(async (tx) => {
    const [server] = await tx
      .insert(servers)
      .values({
        name: input.name.trim(),
        description: input.description?.trim() || null,
        ownerId,
        isPublic: input.isPublic ?? false,
      })
      .returning();

    if (!server) {
      throw new AppError('Failed to create server', 500, 'SERVER_CREATE_FAILED');
    }

    const [everyoneRole] = await tx
      .insert(roles)
      .values({
        serverId: server.id,
        name: '@everyone',
        color: '#94a3b8',
        position: 0,
        permissions: DEFAULT_MEMBER_PERMISSIONS,
        isDefault: true,
      })
      .returning();

    const [founderRole] = await tx
      .insert(roles)
      .values({
        serverId: server.id,
        name: 'Founder',
        color: '#8b5cf6',
        position: 100,
        permissions: ALL_PERMISSIONS_MASK,
        isHoisted: true,
        isMentionable: true,
      })
      .returning();

    const [member] = await tx
      .insert(serverMembers)
      .values({
        serverId: server.id,
        userId: ownerId,
      })
      .returning();

    if (member && everyoneRole && founderRole) {
      await tx.insert(serverMemberRoles).values([
        { memberId: member.id, roleId: everyoneRole.id },
        { memberId: member.id, roleId: founderRole.id },
      ]);
    }

    const [textCat] = await tx
      .insert(channelCategories)
      .values({
        serverId: server.id,
        name: 'Text Channels',
        position: 0,
      })
      .returning();

    const [voiceCat] = await tx
      .insert(channelCategories)
      .values({
        serverId: server.id,
        name: 'Voice Channels',
        position: 1,
      })
      .returning();

    await tx.insert(channels).values([
      {
        serverId: server.id,
        categoryId: textCat?.id ?? null,
        name: 'general',
        topic: `Welcome to ${server.name}!`,
        type: 'text',
        position: 0,
      },
      {
        serverId: server.id,
        categoryId: voiceCat?.id ?? null,
        name: 'Lounge',
        topic: 'Voice and video hangout',
        type: 'voice',
        position: 0,
      },
    ]);

    return server.id;
  });

  return getServerDetail(createdServerId, ownerId);
}

export async function updateServer(
  serverId: string,
  userId: string,
  input: UpdateServerInput,
): Promise<ServerDetail> {
  await requireServerPermission(serverId, userId, PERMISSIONS.MANAGE_SERVER);
  const db = getDb();

  const updateFields: Partial<typeof servers.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (input.name !== undefined) updateFields.name = input.name.trim();
  if (input.description !== undefined) updateFields.description = input.description?.trim() || null;
  if (input.isPublic !== undefined) updateFields.isPublic = input.isPublic;
  if (input.iconUrl !== undefined) updateFields.iconUrl = input.iconUrl;
  if (input.bannerUrl !== undefined) updateFields.bannerUrl = input.bannerUrl;

  await db.update(servers).set(updateFields).where(eq(servers.id, serverId));

  return getServerDetail(serverId, userId);
}

export async function deleteServer(serverId: string, userId: string): Promise<void> {
  const ctx = await getServerMemberContext(serverId, userId);
  if (!ctx.isOwner) {
    throw new AppError('Only the server owner can delete this server', 403, 'OWNER_ONLY');
  }

  const db = getDb();
  await db.delete(servers).where(eq(servers.id, serverId));
}

async function addMemberToServer(
  serverId: string,
  userId: string,
): Promise<{ alreadyMember: boolean }> {
  const db = getDb();

  const [ban] = await db
    .select({ id: serverBans.id })
    .from(serverBans)
    .where(and(eq(serverBans.serverId, serverId), eq(serverBans.userId, userId)))
    .limit(1);

  if (ban) {
    throw new AppError('You are banned from this server', 403, 'USER_BANNED');
  }

  const [existing] = await db
    .select({ id: serverMembers.id })
    .from(serverMembers)
    .where(and(eq(serverMembers.serverId, serverId), eq(serverMembers.userId, userId)))
    .limit(1);

  if (existing) {
    return { alreadyMember: true };
  }

  await db.transaction(async (tx) => {
    const [member] = await tx
      .insert(serverMembers)
      .values({ serverId, userId })
      .returning();

    const [defaultRole] = await tx
      .select({ id: roles.id })
      .from(roles)
      .where(and(eq(roles.serverId, serverId), eq(roles.isDefault, true)))
      .limit(1);

    if (member && defaultRole) {
      await tx.insert(serverMemberRoles).values({
        memberId: member.id,
        roleId: defaultRole.id,
      });
    }
  });

  return { alreadyMember: false };
}

export async function joinPublicServer(serverId: string, userId: string): Promise<ServerDetail> {
  const db = getDb();
  const [server] = await db.select().from(servers).where(eq(servers.id, serverId)).limit(1);
  if (!server) {
    throw new AppError('Server not found', 404, 'SERVER_NOT_FOUND');
  }
  if (!server.isPublic) {
    throw new AppError('This server is private. You need an invite link to join.', 403, 'SERVER_PRIVATE');
  }

  await addMemberToServer(serverId, userId);
  return getServerDetail(serverId, userId);
}

export async function leaveServer(serverId: string, userId: string): Promise<void> {
  const ctx = await getServerMemberContext(serverId, userId);
  if (ctx.isOwner) {
    throw new AppError(
      'Server owners cannot leave their own server. Delete the server instead.',
      400,
      'OWNER_CANNOT_LEAVE',
    );
  }

  const db = getDb();
  await db
    .delete(serverMembers)
    .where(and(eq(serverMembers.serverId, serverId), eq(serverMembers.userId, userId)));
}

export async function listServerMembers(
  serverId: string,
  userId: string,
): Promise<ServerMemberItem[]> {
  const ctx = await getServerMemberContext(serverId, userId);
  const db = getDb();

  const rows = await db
    .select({
      member: serverMembers,
      profile: {
        id: profiles.id,
        username: profiles.username,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
        status: profiles.status,
        customStatus: profiles.customStatus,
      },
    })
    .from(serverMembers)
    .innerJoin(profiles, eq(serverMembers.userId, profiles.id))
    .where(eq(serverMembers.serverId, serverId))
    .orderBy(asc(serverMembers.joinedAt));

  const memberIds = rows.map((r) => r.member.id);
  const [allRoles, links] = await Promise.all([
    db
      .select()
      .from(roles)
      .where(eq(roles.serverId, serverId))
      .orderBy(desc(roles.position)),
    memberIds.length > 0
      ? db
          .select()
          .from(serverMemberRoles)
          .where(inArray(serverMemberRoles.memberId, memberIds))
      : Promise.resolve([]),
  ]);

  const roleMap = new Map(allRoles.map((r) => [r.id, mapRole(r)]));
  const memberRoleMap = new Map<string, RoleSummary[]>();

  for (const link of links) {
    const role = roleMap.get(link.roleId);
    if (!role) continue;
    const list = memberRoleMap.get(link.memberId) ?? [];
    list.push(role);
    memberRoleMap.set(link.memberId, list);
  }

  return rows.map(({ member, profile }) => ({
    id: member.id,
    serverId: member.serverId,
    userId: member.userId,
    nickname: member.nickname,
    isOwner: member.userId === ctx.server.ownerId,
    joinedAt: member.joinedAt.toISOString(),
    user: profile,
    roles: (memberRoleMap.get(member.id) ?? []).sort((a, b) => b.position - a.position),
  }));
}

export async function updateMyNickname(
  serverId: string,
  userId: string,
  nickname: string | null,
): Promise<{ nickname: string | null }> {
  const ctx = await getServerMemberContext(serverId, userId);
  const db = getDb();

  const normalized = nickname?.trim() || null;
  await db
    .update(serverMembers)
    .set({ nickname: normalized })
    .where(eq(serverMembers.id, ctx.member.id));

  return { nickname: normalized };
}

export async function kickServerMember(
  serverId: string,
  actorUserId: string,
  targetUserId: string,
): Promise<void> {
  const actorCtx = await requireServerPermission(serverId, actorUserId, PERMISSIONS.KICK_MEMBERS);

  if (targetUserId === actorUserId) {
    throw new AppError('You cannot kick yourself. Use Leave Server instead.', 400, 'CANNOT_KICK_SELF');
  }
  if (targetUserId === actorCtx.server.ownerId) {
    throw new AppError('Cannot kick the server owner', 403, 'CANNOT_KICK_OWNER');
  }

  const targetCtx = await getServerMemberContext(serverId, targetUserId).catch((err) => {
    if (err instanceof AppError && err.code === 'NOT_SERVER_MEMBER') {
      throw new AppError('Target user is not a member of this server', 404, 'MEMBER_NOT_FOUND');
    }
    throw err;
  });

  if (!actorCtx.isOwner && targetCtx.highestRolePosition >= actorCtx.highestRolePosition) {
    throw new AppError(
      'You cannot kick a member with an equal or higher role',
      403,
      'ROLE_HIERARCHY_VIOLATION',
    );
  }

  const db = getDb();
  await db.delete(serverMembers).where(eq(serverMembers.id, targetCtx.member.id));
}

export async function listServerBans(
  serverId: string,
  userId: string,
): Promise<ServerBanItem[]> {
  await requireServerPermission(serverId, userId, PERMISSIONS.BAN_MEMBERS);
  const db = getDb();

  const rows = await db
    .select({
      ban: serverBans,
      user: {
        id: profiles.id,
        username: profiles.username,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
      },
    })
    .from(serverBans)
    .innerJoin(profiles, eq(serverBans.userId, profiles.id))
    .where(eq(serverBans.serverId, serverId))
    .orderBy(desc(serverBans.createdAt));

  return rows.map(({ ban, user }) => ({
    id: ban.id,
    serverId: ban.serverId,
    userId: ban.userId,
    reason: ban.reason,
    createdAt: ban.createdAt.toISOString(),
    user,
  }));
}

export async function banServerMember(
  serverId: string,
  actorUserId: string,
  targetUserId: string,
  input: BanMemberInput,
): Promise<void> {
  const actorCtx = await requireServerPermission(serverId, actorUserId, PERMISSIONS.BAN_MEMBERS);

  if (targetUserId === actorUserId) {
    throw new AppError('You cannot ban yourself', 400, 'CANNOT_BAN_SELF');
  }
  if (targetUserId === actorCtx.server.ownerId) {
    throw new AppError('Cannot ban the server owner', 403, 'CANNOT_BAN_OWNER');
  }

  const db = getDb();
  const [targetProfile] = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(eq(profiles.id, targetUserId))
    .limit(1);

  if (!targetProfile) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  const targetCtx = await getServerMemberContext(serverId, targetUserId).catch(() => null);
  if (
    targetCtx &&
    !actorCtx.isOwner &&
    targetCtx.highestRolePosition >= actorCtx.highestRolePosition
  ) {
    throw new AppError(
      'You cannot ban a member with an equal or higher role',
      403,
      'ROLE_HIERARCHY_VIOLATION',
    );
  }

  await db.transaction(async (tx) => {
    await tx
      .delete(serverMembers)
      .where(and(eq(serverMembers.serverId, serverId), eq(serverMembers.userId, targetUserId)));

    await tx
      .insert(serverBans)
      .values({
        serverId,
        userId: targetUserId,
        bannedBy: actorUserId,
        reason: input.reason?.trim() || null,
      })
      .onConflictDoUpdate({
        target: [serverBans.serverId, serverBans.userId],
        set: {
          bannedBy: actorUserId,
          reason: input.reason?.trim() || null,
          createdAt: new Date(),
        },
      });
  });
}

export async function unbanServerMember(
  serverId: string,
  actorUserId: string,
  targetUserId: string,
): Promise<void> {
  await requireServerPermission(serverId, actorUserId, PERMISSIONS.BAN_MEMBERS);
  const db = getDb();

  await db
    .delete(serverBans)
    .where(and(eq(serverBans.serverId, serverId), eq(serverBans.userId, targetUserId)));
}

export async function listServerInvites(
  serverId: string,
  userId: string,
): Promise<InviteItem[]> {
  await requireServerPermission(serverId, userId, PERMISSIONS.CREATE_INVITES);
  const db = getDb();

  const rows = await db
    .select({
      invite: invites,
      inviter: {
        id: profiles.id,
        username: profiles.username,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
      },
    })
    .from(invites)
    .leftJoin(profiles, eq(invites.inviterId, profiles.id))
    .where(eq(invites.serverId, serverId))
    .orderBy(desc(invites.createdAt));

  return rows.map(({ invite, inviter }) => ({
    id: invite.id,
    code: invite.code,
    serverId: invite.serverId,
    inviterId: invite.inviterId,
    maxUses: invite.maxUses,
    usesCount: invite.usesCount,
    expiresAt: invite.expiresAt ? invite.expiresAt.toISOString() : null,
    createdAt: invite.createdAt.toISOString(),
    inviter: inviter?.id ? inviter : null,
  }));
}

export async function createServerInvite(
  serverId: string,
  userId: string,
  input: CreateInviteInput,
): Promise<InviteItem> {
  await requireServerPermission(serverId, userId, PERMISSIONS.CREATE_INVITES);
  const db = getDb();

  const expiresAt =
    input.expiresInHours !== null && input.expiresInHours !== undefined
      ? new Date(Date.now() + input.expiresInHours * 60 * 60 * 1000)
      : null;

  const code = generateInviteCode();

  const [created] = await db
    .insert(invites)
    .values({
      code,
      serverId,
      inviterId: userId,
      channelId: input.channelId ?? null,
      maxUses: input.maxUses ?? null,
      expiresAt,
    })
    .returning();

  if (!created) {
    throw new AppError('Failed to create invite', 500, 'INVITE_CREATE_FAILED');
  }

  const [inviter] = await db
    .select({
      id: profiles.id,
      username: profiles.username,
      displayName: profiles.displayName,
      avatarUrl: profiles.avatarUrl,
    })
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1);

  return {
    id: created.id,
    code: created.code,
    serverId: created.serverId,
    inviterId: created.inviterId,
    maxUses: created.maxUses,
    usesCount: created.usesCount,
    expiresAt: created.expiresAt ? created.expiresAt.toISOString() : null,
    createdAt: created.createdAt.toISOString(),
    inviter: inviter ?? null,
  };
}

export async function revokeServerInvite(
  serverId: string,
  inviteId: string,
  userId: string,
): Promise<void> {
  const ctx = await getServerMemberContext(serverId, userId);
  const db = getDb();

  const [invite] = await db
    .select()
    .from(invites)
    .where(and(eq(invites.id, inviteId), eq(invites.serverId, serverId)))
    .limit(1);

  if (!invite) {
    throw new AppError('Invite not found', 404, 'INVITE_NOT_FOUND');
  }

  const canManage =
    ctx.isOwner ||
    (ctx.permissions & PERMISSIONS.MANAGE_SERVER) === PERMISSIONS.MANAGE_SERVER ||
    invite.inviterId === userId;

  if (!canManage) {
    throw new AppError('You do not have permission to revoke this invite', 403, 'FORBIDDEN');
  }

  await db.delete(invites).where(eq(invites.id, inviteId));
}

export async function getInvitePreview(code: string): Promise<InvitePreview> {
  const db = getDb();
  const [row] = await db
    .select({
      invite: invites,
      server: servers,
    })
    .from(invites)
    .innerJoin(servers, eq(invites.serverId, servers.id))
    .where(eq(invites.code, code.trim()))
    .limit(1);

  if (!row) {
    throw new AppError('Invite link is invalid or has been revoked', 404, 'INVITE_NOT_FOUND');
  }

  const [countRow] = await db
    .select({ total: count() })
    .from(serverMembers)
    .where(eq(serverMembers.serverId, row.server.id));

  const now = Date.now();
  const isExpired = Boolean(row.invite.expiresAt && row.invite.expiresAt.getTime() <= now);
  const isExhausted = Boolean(
    row.invite.maxUses !== null && row.invite.usesCount >= row.invite.maxUses,
  );

  return {
    code: row.invite.code,
    expiresAt: row.invite.expiresAt ? row.invite.expiresAt.toISOString() : null,
    maxUses: row.invite.maxUses,
    usesCount: row.invite.usesCount,
    isExpired,
    isExhausted,
    server: {
      id: row.server.id,
      name: row.server.name,
      description: row.server.description,
      iconUrl: row.server.iconUrl,
      memberCount: Number(countRow?.total ?? 0),
    },
  };
}

export async function acceptInvite(code: string, userId: string): Promise<ServerDetail> {
  const db = getDb();
  const [invite] = await db
    .select()
    .from(invites)
    .where(eq(invites.code, code.trim()))
    .limit(1);

  if (!invite) {
    throw new AppError('Invite link is invalid or has been revoked', 404, 'INVITE_NOT_FOUND');
  }

  if (invite.expiresAt && invite.expiresAt.getTime() <= Date.now()) {
    throw new AppError('This invite link has expired', 410, 'INVITE_EXPIRED');
  }

  if (invite.maxUses !== null && invite.usesCount >= invite.maxUses) {
    throw new AppError('This invite link has reached its maximum uses', 410, 'INVITE_EXHAUSTED');
  }

  const { alreadyMember } = await addMemberToServer(invite.serverId, userId);

  if (!alreadyMember) {
    await db
      .update(invites)
      .set({ usesCount: sql`${invites.usesCount} + 1` })
      .where(eq(invites.id, invite.id));
  }

  return getServerDetail(invite.serverId, userId);
}
