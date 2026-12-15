import { and, asc, eq, inArray, max } from 'drizzle-orm';
import {
  PERMISSIONS,
  hasPermission,
  type ChannelCategoryPreview,
  type ChannelDetail,
  type ChannelPermissionOverrideItem,
  type ChannelPreview,
  type CreateCategoryInput,
  type CreateChannelInput,
  type UpdateCategoryInput,
  type UpdateChannelInput,
  type UpsertChannelOverrideInput,
} from '@aether/shared';
import { getDb } from '../../db/index.js';
import {
  channelCategories,
  channelPermissionOverrides,
  channels,
  roles,
  serverMembers,
} from '../../db/schema/index.js';
import {
  computeChannelPermissions,
  getServerMemberContext,
  requireChannelPermission,
  requireServerPermission,
} from '../../lib/permissions.js';
import { AppError } from '../../middleware/error-handler.js';

function formatChannelName(raw: string, type: 'text' | 'voice' | 'announcement'): string {
  const trimmed = raw.trim();
  if (type === 'voice') {
    return trimmed;
  }
  const slug = trimmed
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-_]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return slug || 'channel';
}

function mapOverride(
  ov: typeof channelPermissionOverrides.$inferSelect,
): ChannelPermissionOverrideItem {
  return {
    id: ov.id,
    channelId: ov.channelId,
    targetType: ov.targetType,
    targetId: ov.targetId,
    allow: ov.allow.toString(),
    deny: ov.deny.toString(),
  };
}

export async function listServerChannels(
  serverId: string,
  userId: string,
): Promise<ChannelPreview[]> {
  const ctx = await getServerMemberContext(serverId, userId);
  const db = getDb();

  const serverChannels = await db
    .select()
    .from(channels)
    .where(eq(channels.serverId, serverId))
    .orderBy(asc(channels.position), asc(channels.createdAt));

  const channelIds = serverChannels.map((c) => c.id);
  const overrides =
    channelIds.length > 0
      ? await db
          .select()
          .from(channelPermissionOverrides)
          .where(inArray(channelPermissionOverrides.channelId, channelIds))
      : [];

  return serverChannels
    .map((ch) => ({
      ch,
      perms: computeChannelPermissions(ctx, ch, overrides),
    }))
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
}

export async function createCategory(
  serverId: string,
  userId: string,
  input: CreateCategoryInput,
): Promise<ChannelCategoryPreview> {
  await requireServerPermission(serverId, userId, PERMISSIONS.MANAGE_CHANNELS);
  const db = getDb();

  const [maxPosRow] = await db
    .select({ maxPos: max(channelCategories.position) })
    .from(channelCategories)
    .where(eq(channelCategories.serverId, serverId));

  const position = input.position ?? (maxPosRow?.maxPos ?? -1) + 1;

  const [created] = await db
    .insert(channelCategories)
    .values({
      serverId,
      name: input.name.trim(),
      position,
    })
    .returning();

  if (!created) {
    throw new AppError('Failed to create category', 500, 'CATEGORY_CREATE_FAILED');
  }

  return {
    id: created.id,
    serverId: created.serverId,
    name: created.name,
    position: created.position,
  };
}

export async function updateCategory(
  serverId: string,
  categoryId: string,
  userId: string,
  input: UpdateCategoryInput,
): Promise<ChannelCategoryPreview> {
  await requireServerPermission(serverId, userId, PERMISSIONS.MANAGE_CHANNELS);
  const db = getDb();

  const updateFields: Partial<typeof channelCategories.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (input.name !== undefined) updateFields.name = input.name.trim();
  if (input.position !== undefined) updateFields.position = input.position;

  const [updated] = await db
    .update(channelCategories)
    .set(updateFields)
    .where(
      and(eq(channelCategories.id, categoryId), eq(channelCategories.serverId, serverId)),
    )
    .returning();

  if (!updated) {
    throw new AppError('Category not found', 404, 'CATEGORY_NOT_FOUND');
  }

  return {
    id: updated.id,
    serverId: updated.serverId,
    name: updated.name,
    position: updated.position,
  };
}

export async function deleteCategory(
  serverId: string,
  categoryId: string,
  userId: string,
): Promise<void> {
  await requireServerPermission(serverId, userId, PERMISSIONS.MANAGE_CHANNELS);
  const db = getDb();

  const [existing] = await db
    .select({ id: channelCategories.id })
    .from(channelCategories)
    .where(
      and(eq(channelCategories.id, categoryId), eq(channelCategories.serverId, serverId)),
    )
    .limit(1);

  if (!existing) {
    throw new AppError('Category not found', 404, 'CATEGORY_NOT_FOUND');
  }

  await db.transaction(async (tx) => {
    await tx
      .update(channels)
      .set({ categoryId: null, updatedAt: new Date() })
      .where(and(eq(channels.serverId, serverId), eq(channels.categoryId, categoryId)));

    await tx
      .delete(channelCategories)
      .where(
        and(eq(channelCategories.id, categoryId), eq(channelCategories.serverId, serverId)),
      );
  });
}

export async function createChannel(
  serverId: string,
  userId: string,
  input: CreateChannelInput,
): Promise<ChannelDetail> {
  await requireServerPermission(serverId, userId, PERMISSIONS.MANAGE_CHANNELS);
  const db = getDb();

  if (input.categoryId) {
    const [cat] = await db
      .select({ id: channelCategories.id })
      .from(channelCategories)
      .where(
        and(eq(channelCategories.id, input.categoryId), eq(channelCategories.serverId, serverId)),
      )
      .limit(1);
    if (!cat) {
      throw new AppError('Category does not belong to this server', 400, 'INVALID_CATEGORY');
    }
  }

  const [maxPosRow] = await db
    .select({ maxPos: max(channels.position) })
    .from(channels)
    .where(eq(channels.serverId, serverId));

  const position = (maxPosRow?.maxPos ?? -1) + 1;
  const formattedName = formatChannelName(input.name, input.type);

  const createdChannelId = await db.transaction(async (tx) => {
    const [channel] = await tx
      .insert(channels)
      .values({
        serverId,
        categoryId: input.categoryId ?? null,
        name: formattedName,
        topic: input.topic?.trim() || null,
        type: input.type,
        isPrivate: input.isPrivate ?? false,
        position,
        slowmodeSeconds: input.slowmodeSeconds ?? 0,
      })
      .returning();

    if (!channel) {
      throw new AppError('Failed to create channel', 500, 'CHANNEL_CREATE_FAILED');
    }

    if (input.isPrivate) {
      const [everyoneRole] = await tx
        .select({ id: roles.id })
        .from(roles)
        .where(and(eq(roles.serverId, serverId), eq(roles.isDefault, true)))
        .limit(1);

      const overridesToInsert: Array<typeof channelPermissionOverrides.$inferInsert> = [];

      if (everyoneRole) {
        overridesToInsert.push({
          channelId: channel.id,
          targetType: 'role',
          targetId: everyoneRole.id,
          allow: 0n,
          deny: PERMISSIONS.VIEW_CHANNEL,
        });
      }

      if (input.allowedRoleIds.length > 0) {
        const validRoles = await tx
          .select({ id: roles.id })
          .from(roles)
          .where(and(eq(roles.serverId, serverId), inArray(roles.id, input.allowedRoleIds)));
        for (const role of validRoles) {
          if (everyoneRole && role.id === everyoneRole.id) continue;
          overridesToInsert.push({
            channelId: channel.id,
            targetType: 'role',
            targetId: role.id,
            allow: PERMISSIONS.VIEW_CHANNEL,
            deny: 0n,
          });
        }
      }

      const memberSet = new Set(input.allowedMemberIds);
      memberSet.add(userId); // Creator always retains access if non-owner with MANAGE_CHANNELS
      const validMembers = await tx
        .select({ userId: serverMembers.userId })
        .from(serverMembers)
        .where(
          and(
            eq(serverMembers.serverId, serverId),
            inArray(serverMembers.userId, Array.from(memberSet)),
          ),
        );

      for (const m of validMembers) {
        overridesToInsert.push({
          channelId: channel.id,
          targetType: 'member',
          targetId: m.userId,
          allow: PERMISSIONS.VIEW_CHANNEL,
          deny: 0n,
        });
      }

      if (overridesToInsert.length > 0) {
        await tx.insert(channelPermissionOverrides).values(overridesToInsert);
      }
    }

    return channel.id;
  });

  return getChannelDetail(createdChannelId, userId);
}

export async function getChannelDetail(
  channelId: string,
  userId: string,
): Promise<ChannelDetail> {
  const { channel, memberCtx, channelPermissions } = await requireChannelPermission(
    channelId,
    userId,
    PERMISSIONS.VIEW_CHANNEL,
  );
  const db = getDb();

  const canManageChannels = hasPermission(memberCtx.permissions, PERMISSIONS.MANAGE_CHANNELS);
  const overrides = canManageChannels
    ? await db
        .select()
        .from(channelPermissionOverrides)
        .where(eq(channelPermissionOverrides.channelId, channelId))
    : [];

  return {
    id: channel.id,
    serverId: channel.serverId,
    categoryId: channel.categoryId,
    name: channel.name,
    topic: channel.topic,
    type: channel.type,
    isPrivate: channel.isPrivate,
    position: channel.position,
    slowmodeSeconds: channel.slowmodeSeconds,
    myPermissions: channelPermissions.toString(),
    overrides: overrides.map(mapOverride),
  };
}

export async function updateChannel(
  channelId: string,
  userId: string,
  input: UpdateChannelInput,
): Promise<ChannelDetail> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(channels)
    .where(eq(channels.id, channelId))
    .limit(1);

  if (!existing) {
    throw new AppError('Channel not found', 404, 'CHANNEL_NOT_FOUND');
  }

  await requireServerPermission(existing.serverId, userId, PERMISSIONS.MANAGE_CHANNELS);

  if (input.categoryId) {
    const [cat] = await db
      .select({ id: channelCategories.id })
      .from(channelCategories)
      .where(
        and(
          eq(channelCategories.id, input.categoryId),
          eq(channelCategories.serverId, existing.serverId),
        ),
      )
      .limit(1);
    if (!cat) {
      throw new AppError('Category does not belong to this server', 400, 'INVALID_CATEGORY');
    }
  }

  const updateFields: Partial<typeof channels.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (input.name !== undefined) {
    updateFields.name = formatChannelName(input.name, existing.type);
  }
  if (input.topic !== undefined) updateFields.topic = input.topic?.trim() || null;
  if (input.categoryId !== undefined) updateFields.categoryId = input.categoryId;
  if (input.isPrivate !== undefined) updateFields.isPrivate = input.isPrivate;
  if (input.position !== undefined) updateFields.position = input.position;
  if (input.slowmodeSeconds !== undefined) updateFields.slowmodeSeconds = input.slowmodeSeconds;

  await db.transaction(async (tx) => {
    await tx.update(channels).set(updateFields).where(eq(channels.id, channelId));

    if (input.isPrivate !== undefined && input.isPrivate !== existing.isPrivate) {
      const [everyoneRole] = await tx
        .select({ id: roles.id })
        .from(roles)
        .where(and(eq(roles.serverId, existing.serverId), eq(roles.isDefault, true)))
        .limit(1);

      if (everyoneRole) {
        if (input.isPrivate) {
          await tx
            .insert(channelPermissionOverrides)
            .values({
              channelId,
              targetType: 'role',
              targetId: everyoneRole.id,
              allow: 0n,
              deny: PERMISSIONS.VIEW_CHANNEL,
            })
            .onConflictDoUpdate({
              target: [
                channelPermissionOverrides.channelId,
                channelPermissionOverrides.targetType,
                channelPermissionOverrides.targetId,
              ],
              set: {
                deny: PERMISSIONS.VIEW_CHANNEL,
              },
            });
        } else {
          await tx
            .delete(channelPermissionOverrides)
            .where(
              and(
                eq(channelPermissionOverrides.channelId, channelId),
                eq(channelPermissionOverrides.targetType, 'role'),
                eq(channelPermissionOverrides.targetId, everyoneRole.id),
              ),
            );
        }
      }
    }
  });

  return getChannelDetail(channelId, userId);
}

export async function deleteChannel(channelId: string, userId: string): Promise<void> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(channels)
    .where(eq(channels.id, channelId))
    .limit(1);

  if (!existing) {
    throw new AppError('Channel not found', 404, 'CHANNEL_NOT_FOUND');
  }

  await requireServerPermission(existing.serverId, userId, PERMISSIONS.MANAGE_CHANNELS);
  await db.delete(channels).where(eq(channels.id, channelId));
}

export async function upsertChannelOverride(
  channelId: string,
  userId: string,
  input: UpsertChannelOverrideInput,
): Promise<ChannelPermissionOverrideItem> {
  const db = getDb();
  const [channel] = await db
    .select()
    .from(channels)
    .where(eq(channels.id, channelId))
    .limit(1);

  if (!channel) {
    throw new AppError('Channel not found', 404, 'CHANNEL_NOT_FOUND');
  }

  await requireServerPermission(channel.serverId, userId, PERMISSIONS.MANAGE_CHANNELS);

  if (input.targetType === 'role') {
    const [role] = await db
      .select({ id: roles.id })
      .from(roles)
      .where(and(eq(roles.id, input.targetId), eq(roles.serverId, channel.serverId)))
      .limit(1);
    if (!role) {
      throw new AppError('Role does not belong to this server', 400, 'INVALID_TARGET');
    }
  } else {
    const [member] = await db
      .select({ id: serverMembers.id })
      .from(serverMembers)
      .where(
        and(
          eq(serverMembers.userId, input.targetId),
          eq(serverMembers.serverId, channel.serverId),
        ),
      )
      .limit(1);
    if (!member) {
      throw new AppError('Member does not belong to this server', 400, 'INVALID_TARGET');
    }
  }

  const allowMask = BigInt(input.allow);
  const denyMask = BigInt(input.deny) & ~allowMask; // Ensure no bit is simultaneously allowed & denied

  const [saved] = await db
    .insert(channelPermissionOverrides)
    .values({
      channelId,
      targetType: input.targetType,
      targetId: input.targetId,
      allow: allowMask,
      deny: denyMask,
    })
    .onConflictDoUpdate({
      target: [
        channelPermissionOverrides.channelId,
        channelPermissionOverrides.targetType,
        channelPermissionOverrides.targetId,
      ],
      set: {
        allow: allowMask,
        deny: denyMask,
      },
    })
    .returning();

  if (!saved) {
    throw new AppError('Failed to save permission override', 500, 'OVERRIDE_SAVE_FAILED');
  }

  return mapOverride(saved);
}

export async function deleteChannelOverride(
  channelId: string,
  overrideId: string,
  userId: string,
): Promise<void> {
  const db = getDb();
  const [channel] = await db
    .select()
    .from(channels)
    .where(eq(channels.id, channelId))
    .limit(1);

  if (!channel) {
    throw new AppError('Channel not found', 404, 'CHANNEL_NOT_FOUND');
  }

  await requireServerPermission(channel.serverId, userId, PERMISSIONS.MANAGE_CHANNELS);

  await db
    .delete(channelPermissionOverrides)
    .where(
      and(
        eq(channelPermissionOverrides.id, overrideId),
        eq(channelPermissionOverrides.channelId, channelId),
      ),
    );
}
