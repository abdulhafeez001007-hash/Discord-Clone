import { and, asc, desc, eq, inArray, max } from 'drizzle-orm';
import {
  DEFAULT_MEMBER_PERMISSIONS,
  PERMISSIONS,
  hasPermission,
  type AssignMemberRolesInput,
  type CreateRoleInput,
  type RoleSummary,
  type UpdateRoleInput,
} from '@aether/shared';
import { getDb } from '../../db/index.js';
import { roles, serverMemberRoles, serverMembers } from '../../db/schema/index.js';
import { getServerMemberContext, requireServerPermission } from '../../lib/permissions.js';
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

export async function listServerRoles(
  serverId: string,
  userId: string,
): Promise<RoleSummary[]> {
  await getServerMemberContext(serverId, userId);
  const db = getDb();
  const rows = await db
    .select()
    .from(roles)
    .where(eq(roles.serverId, serverId))
    .orderBy(desc(roles.position), asc(roles.createdAt));

  return rows.map(mapRole);
}

export async function createRole(
  serverId: string,
  userId: string,
  input: CreateRoleInput,
): Promise<RoleSummary> {
  const ctx = await requireServerPermission(serverId, userId, PERMISSIONS.MANAGE_ROLES);
  const db = getDb();

  const permMask =
    input.permissions !== undefined ? BigInt(input.permissions) : DEFAULT_MEMBER_PERMISSIONS;

  if (
    !ctx.isOwner &&
    !hasPermission(ctx.permissions, PERMISSIONS.ADMINISTRATOR) &&
    (permMask & PERMISSIONS.ADMINISTRATOR) === PERMISSIONS.ADMINISTRATOR
  ) {
    throw new AppError(
      'Only administrators can grant the Administrator permission',
      403,
      'CANNOT_GRANT_ADMIN',
    );
  }

  const [maxPosRow] = await db
    .select({ maxPos: max(roles.position) })
    .from(roles)
    .where(eq(roles.serverId, serverId));

  const nextPos = ctx.isOwner
    ? Math.max(1, (maxPosRow?.maxPos ?? 0) + 1)
    : Math.max(1, Math.min(ctx.highestRolePosition - 1, (maxPosRow?.maxPos ?? 0) + 1));

  const [created] = await db
    .insert(roles)
    .values({
      serverId,
      name: input.name.trim(),
      color: input.color ?? '#94a3b8',
      permissions: permMask,
      isHoisted: input.isHoisted ?? false,
      isMentionable: input.isMentionable ?? false,
      position: input.position ?? nextPos,
      isDefault: false,
    })
    .returning();

  if (!created) {
    throw new AppError('Failed to create role', 500, 'ROLE_CREATE_FAILED');
  }

  return mapRole(created);
}

export async function updateRole(
  serverId: string,
  roleId: string,
  userId: string,
  input: UpdateRoleInput,
): Promise<RoleSummary> {
  const ctx = await requireServerPermission(serverId, userId, PERMISSIONS.MANAGE_ROLES);
  const db = getDb();

  const [targetRole] = await db
    .select()
    .from(roles)
    .where(and(eq(roles.id, roleId), eq(roles.serverId, serverId)))
    .limit(1);

  if (!targetRole) {
    throw new AppError('Role not found', 404, 'ROLE_NOT_FOUND');
  }

  if (!ctx.isOwner && !targetRole.isDefault && targetRole.position >= ctx.highestRolePosition) {
    throw new AppError(
      'You cannot edit a role at or above your highest role',
      403,
      'ROLE_HIERARCHY_VIOLATION',
    );
  }

  const updateFields: Partial<typeof roles.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (input.name !== undefined && !targetRole.isDefault) {
    updateFields.name = input.name.trim();
  }
  if (input.color !== undefined) updateFields.color = input.color;
  if (input.isHoisted !== undefined && !targetRole.isDefault) {
    updateFields.isHoisted = input.isHoisted;
  }
  if (input.isMentionable !== undefined && !targetRole.isDefault) {
    updateFields.isMentionable = input.isMentionable;
  }
  if (input.position !== undefined && !targetRole.isDefault) {
    if (!ctx.isOwner && input.position >= ctx.highestRolePosition) {
      throw new AppError(
        'Cannot move a role above your own highest role',
        403,
        'ROLE_HIERARCHY_VIOLATION',
      );
    }
    updateFields.position = input.position;
  }
  if (input.permissions !== undefined) {
    const newPerms = BigInt(input.permissions);
    if (
      !ctx.isOwner &&
      !hasPermission(ctx.permissions, PERMISSIONS.ADMINISTRATOR) &&
      (newPerms & PERMISSIONS.ADMINISTRATOR) === PERMISSIONS.ADMINISTRATOR
    ) {
      throw new AppError(
        'Only administrators can grant the Administrator permission',
        403,
        'CANNOT_GRANT_ADMIN',
      );
    }
    updateFields.permissions = newPerms;
  }

  const [updated] = await db
    .update(roles)
    .set(updateFields)
    .where(and(eq(roles.id, roleId), eq(roles.serverId, serverId)))
    .returning();

  if (!updated) {
    throw new AppError('Role not found', 404, 'ROLE_NOT_FOUND');
  }

  return mapRole(updated);
}

export async function deleteRole(
  serverId: string,
  roleId: string,
  userId: string,
): Promise<void> {
  const ctx = await requireServerPermission(serverId, userId, PERMISSIONS.MANAGE_ROLES);
  const db = getDb();

  const [targetRole] = await db
    .select()
    .from(roles)
    .where(and(eq(roles.id, roleId), eq(roles.serverId, serverId)))
    .limit(1);

  if (!targetRole) {
    throw new AppError('Role not found', 404, 'ROLE_NOT_FOUND');
  }
  if (targetRole.isDefault) {
    throw new AppError('The @everyone role cannot be deleted', 400, 'CANNOT_DELETE_DEFAULT_ROLE');
  }
  if (!ctx.isOwner && targetRole.position >= ctx.highestRolePosition) {
    throw new AppError(
      'You cannot delete a role at or above your highest role',
      403,
      'ROLE_HIERARCHY_VIOLATION',
    );
  }

  await db.delete(roles).where(and(eq(roles.id, roleId), eq(roles.serverId, serverId)));
}

export async function assignMemberRoles(
  serverId: string,
  actorUserId: string,
  targetUserId: string,
  input: AssignMemberRolesInput,
): Promise<RoleSummary[]> {
  const actorCtx = await requireServerPermission(serverId, actorUserId, PERMISSIONS.MANAGE_ROLES);
  const db = getDb();

  const [targetMember] = await db
    .select()
    .from(serverMembers)
    .where(and(eq(serverMembers.serverId, serverId), eq(serverMembers.userId, targetUserId)))
    .limit(1);

  if (!targetMember) {
    throw new AppError('Member not found in this server', 404, 'MEMBER_NOT_FOUND');
  }

  const allServerRoles = await db
    .select()
    .from(roles)
    .where(eq(roles.serverId, serverId))
    .orderBy(desc(roles.position));

  const defaultRole = allServerRoles.find((r) => r.isDefault);
  const roleById = new Map(allServerRoles.map((r) => [r.id, r]));

  const requestedIds = Array.from(new Set(input.roleIds)).filter(
    (id) => !defaultRole || id !== defaultRole.id,
  );

  for (const roleId of requestedIds) {
    const role = roleById.get(roleId);
    if (!role) {
      throw new AppError('One or more roles do not belong to this server', 400, 'INVALID_ROLE');
    }
    if (!actorCtx.isOwner && role.position >= actorCtx.highestRolePosition) {
      throw new AppError(
        `You cannot assign role "${role.name}" at or above your highest role`,
        403,
        'ROLE_HIERARCHY_VIOLATION',
      );
    }
  }

  const finalRoleIds = defaultRole ? [defaultRole.id, ...requestedIds] : requestedIds;

  await db.transaction(async (tx) => {
    await tx.delete(serverMemberRoles).where(eq(serverMemberRoles.memberId, targetMember.id));
    if (finalRoleIds.length > 0) {
      await tx.insert(serverMemberRoles).values(
        finalRoleIds.map((roleId) => ({
          memberId: targetMember.id,
          roleId,
        })),
      );
    }
  });

  const assignedSet = new Set(finalRoleIds);
  return allServerRoles.filter((r) => assignedSet.has(r.id)).map(mapRole);
}
