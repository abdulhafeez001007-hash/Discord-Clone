import { z } from 'zod';

export const channelTypeSchema = z.enum(['text', 'voice', 'announcement']);
export type ChannelType = z.infer<typeof channelTypeSchema>;

const bigintStringSchema = z
  .string()
  .regex(/^\d+$/, 'Permissions must be a non-negative integer string');

export const createCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Category name is required')
    .max(50, 'Category name must be at most 50 characters'),
  position: z.number().int().min(0).max(1000).optional(),
});

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

export const updateCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Category name is required')
    .max(50, 'Category name must be at most 50 characters')
    .optional(),
  position: z.number().int().min(0).max(1000).optional(),
});

export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

export const createChannelSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Channel name is required')
    .max(50, 'Channel name must be at most 50 characters'),
  type: channelTypeSchema.default('text'),
  categoryId: z.string().uuid().nullable().optional().default(null),
  topic: z.string().trim().max(300, 'Topic must be at most 300 characters').nullable().optional(),
  isPrivate: z.boolean().optional().default(false),
  slowmodeSeconds: z.number().int().min(0).max(21600).optional().default(0),
  allowedRoleIds: z.array(z.string().uuid()).optional().default([]),
  allowedMemberIds: z.array(z.string().uuid()).optional().default([]),
});

export type CreateChannelInput = z.infer<typeof createChannelSchema>;

export const updateChannelSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Channel name cannot be empty')
    .max(50, 'Channel name must be at most 50 characters')
    .optional(),
  topic: z.string().trim().max(300, 'Topic must be at most 300 characters').nullable().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  isPrivate: z.boolean().optional(),
  position: z.number().int().min(0).max(1000).optional(),
  slowmodeSeconds: z.number().int().min(0).max(21600).optional(),
});

export type UpdateChannelInput = z.infer<typeof updateChannelSchema>;

export const upsertChannelOverrideSchema = z.object({
  targetType: z.enum(['role', 'member']),
  targetId: z.string().uuid(),
  allow: bigintStringSchema,
  deny: bigintStringSchema,
});

export type UpsertChannelOverrideInput = z.infer<typeof upsertChannelOverrideSchema>;

export const createRoleSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Role name is required')
    .max(50, 'Role name must be at most 50 characters'),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Color must be a valid hex color')
    .optional()
    .default('#94a3b8'),
  permissions: bigintStringSchema.optional(),
  isHoisted: z.boolean().optional().default(false),
  isMentionable: z.boolean().optional().default(false),
  position: z.number().int().min(1).max(1000).optional(),
});

export type CreateRoleInput = z.infer<typeof createRoleSchema>;

export const updateRoleSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Role name cannot be empty')
    .max(50, 'Role name must be at most 50 characters')
    .optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Color must be a valid hex color')
    .optional(),
  permissions: bigintStringSchema.optional(),
  isHoisted: z.boolean().optional(),
  isMentionable: z.boolean().optional(),
  position: z.number().int().min(0).max(1000).optional(),
});

export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;

export const assignMemberRolesSchema = z.object({
  roleIds: z.array(z.string().uuid()),
});

export type AssignMemberRolesInput = z.infer<typeof assignMemberRolesSchema>;
