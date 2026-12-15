import { and, eq } from 'drizzle-orm';
import { PERMISSIONS, hasPermission } from '@aether/shared';
import { getDb } from '../db/index.js';
import {
  channelPermissionOverrides,
  channels,
  roles,
  serverMemberRoles,
  serverMembers,
  servers,
} from '../db/schema/index.js';
import { AppError } from '../middleware/error-handler.js';

export const ALL_PERMISSIONS_MASK = Object.values(PERMISSIONS).reduce(
  (acc, flag) => acc | flag,
  0n,
);

export interface ServerMemberContext {
  server: typeof servers.$inferSelect;
  member: typeof serverMembers.$inferSelect;
  isOwner: boolean;
  permissions: bigint;
  highestRolePosition: number;
  memberRoles: Array<typeof roles.$inferSelect>;
}

export async function getServerMemberContext(
  serverId: string,
  userId: string,
): Promise<ServerMemberContext> {
  const db = getDb();

  const [server] = await db
    .select()
    .from(servers)
    .where(eq(servers.id, serverId))
    .limit(1);

  if (!server) {
    throw new AppError('Server not found', 404, 'SERVER_NOT_FOUND');
  }

  const [member] = await db
    .select()
    .from(serverMembers)
    .where(and(eq(serverMembers.serverId, serverId), eq(serverMembers.userId, userId)))
    .limit(1);

  if (!member) {
    throw new AppError('You are not a member of this server', 403, 'NOT_SERVER_MEMBER');
  }

  const isOwner = server.ownerId === userId;

  const allServerRoles = await db
    .select()
    .from(roles)
    .where(eq(roles.serverId, serverId));

  const assignedLinks = await db
    .select({ roleId: serverMemberRoles.roleId })
    .from(serverMemberRoles)
    .where(eq(serverMemberRoles.memberId, member.id));

  const assignedIds = new Set(assignedLinks.map((link) => link.roleId));
  const memberRoles = allServerRoles.filter(
    (role) => role.isDefault || assignedIds.has(role.id),
  );

  let permissions = memberRoles.reduce((acc, role) => acc | role.permissions, 0n);
  if (isOwner || hasPermission(permissions, PERMISSIONS.ADMINISTRATOR)) {
    permissions = ALL_PERMISSIONS_MASK;
  }

  const highestRolePosition = isOwner
    ? Number.MAX_SAFE_INTEGER
    : memberRoles.reduce((max, role) => Math.max(max, role.position), 0);

  return {
    server,
    member,
    isOwner,
    permissions,
    highestRolePosition,
    memberRoles,
  };
}

export async function requireServerPermission(
  serverId: string,
  userId: string,
  requiredPermission: bigint,
): Promise<ServerMemberContext> {
  const ctx = await getServerMemberContext(serverId, userId);

  if (!hasPermission(ctx.permissions, requiredPermission)) {
    throw new AppError(
      'You do not have permission to perform this action',
      403,
      'INSUFFICIENT_PERMISSIONS',
    );
  }

  return ctx;
}

export function computeChannelPermissions(
  ctx: ServerMemberContext,
  channel: Pick<typeof channels.$inferSelect, 'id' | 'isPrivate'>,
  overrides: Array<typeof channelPermissionOverrides.$inferSelect>,
): bigint {
  if (ctx.isOwner || hasPermission(ctx.permissions, PERMISSIONS.ADMINISTRATOR)) {
    return ALL_PERMISSIONS_MASK;
  }

  let perms = ctx.permissions;
  const channelOverrides = overrides.filter((o) => o.channelId === channel.id);

  // 1. Apply @everyone default role override
  const defaultRole = ctx.memberRoles.find((r) => r.isDefault);
  if (defaultRole) {
    const everyoneOverride = channelOverrides.find(
      (o) => o.targetType === 'role' && o.targetId === defaultRole.id,
    );
    if (everyoneOverride) {
      perms = (perms & ~everyoneOverride.deny) | everyoneOverride.allow;
    }
  }

  // 2. Apply member's custom role overrides (OR allows & denies across roles)
  const customRoleIds = new Set(
    ctx.memberRoles.filter((r) => !r.isDefault).map((r) => r.id),
  );
  let roleAllow = 0n;
  let roleDeny = 0n;
  for (const ov of channelOverrides) {
    if (ov.targetType === 'role' && customRoleIds.has(ov.targetId)) {
      roleAllow |= ov.allow;
      roleDeny |= ov.deny;
    }
  }
  perms = (perms & ~roleDeny) | roleAllow;

  // 3. Apply member-specific override
  const memberOverride = channelOverrides.find(
    (o) => o.targetType === 'member' && o.targetId === ctx.member.userId,
  );
  if (memberOverride) {
    perms = (perms & ~memberOverride.deny) | memberOverride.allow;
  }

  // 4. Enforce private channel default visibility unless explicitly allowed via role/member override
  if (channel.isPrivate) {
    const explicitlyAllowedView =
      (roleAllow & PERMISSIONS.VIEW_CHANNEL) === PERMISSIONS.VIEW_CHANNEL ||
      Boolean(
        memberOverride &&
          (memberOverride.allow & PERMISSIONS.VIEW_CHANNEL) === PERMISSIONS.VIEW_CHANNEL,
      );
    const explicitlyDeniedMember = Boolean(
      memberOverride &&
        (memberOverride.deny & PERMISSIONS.VIEW_CHANNEL) === PERMISSIONS.VIEW_CHANNEL,
    );

    if (!explicitlyAllowedView || explicitlyDeniedMember) {
      perms &= ~PERMISSIONS.VIEW_CHANNEL;
    }
  }

  if ((perms & PERMISSIONS.VIEW_CHANNEL) !== PERMISSIONS.VIEW_CHANNEL) {
    return 0n;
  }

  return perms;
}

export interface ChannelAccessContext {
  channel: typeof channels.$inferSelect;
  memberCtx: ServerMemberContext;
  channelPermissions: bigint;
}

export async function requireChannelPermission(
  channelId: string,
  userId: string,
  requiredPermission: bigint = PERMISSIONS.VIEW_CHANNEL,
): Promise<ChannelAccessContext> {
  const db = getDb();

  const [channel] = await db
    .select()
    .from(channels)
    .where(eq(channels.id, channelId))
    .limit(1);

  if (!channel) {
    throw new AppError('Channel not found', 404, 'CHANNEL_NOT_FOUND');
  }

  const memberCtx = await getServerMemberContext(channel.serverId, userId);
  const overrides = await db
    .select()
    .from(channelPermissionOverrides)
    .where(eq(channelPermissionOverrides.channelId, channelId));

  const channelPermissions = computeChannelPermissions(memberCtx, channel, overrides);

  if (
    !hasPermission(channelPermissions, PERMISSIONS.VIEW_CHANNEL) ||
    !hasPermission(channelPermissions, requiredPermission)
  ) {
    throw new AppError(
      'You do not have permission to access this channel',
      403,
      'CHANNEL_FORBIDDEN',
    );
  }

  return {
    channel,
    memberCtx,
    channelPermissions,
  };
}
