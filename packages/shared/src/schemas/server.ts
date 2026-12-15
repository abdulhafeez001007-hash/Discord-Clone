import { z } from 'zod';

export const MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
] as const;

export const createServerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Server name must be at least 2 characters')
    .max(60, 'Server name must be at most 60 characters'),
  description: z
    .string()
    .trim()
    .max(300, 'Description must be at most 300 characters')
    .nullable()
    .optional(),
  isPublic: z.boolean().optional().default(false),
});

export type CreateServerInput = z.infer<typeof createServerSchema>;

export const updateServerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Server name must be at least 2 characters')
    .max(60, 'Server name must be at most 60 characters')
    .optional(),
  description: z
    .string()
    .trim()
    .max(300, 'Description must be at most 300 characters')
    .nullable()
    .optional(),
  isPublic: z.boolean().optional(),
  iconUrl: z.string().url('Invalid icon URL').nullable().optional(),
  bannerUrl: z.string().url('Invalid banner URL').nullable().optional(),
});

export type UpdateServerInput = z.infer<typeof updateServerSchema>;

export const createInviteSchema = z.object({
  maxUses: z.number().int().min(1).max(1000).nullable().optional().default(null),
  expiresInHours: z.number().int().min(1).max(720).nullable().optional().default(24),
  channelId: z.string().uuid().nullable().optional().default(null),
});

export type CreateInviteInput = z.infer<typeof createInviteSchema>;

export const updateNicknameSchema = z.object({
  nickname: z
    .string()
    .trim()
    .max(32, 'Nickname must be at most 32 characters')
    .nullable(),
});

export type UpdateNicknameInput = z.infer<typeof updateNicknameSchema>;

export const banMemberSchema = z.object({
  reason: z.string().trim().max(300, 'Reason must be at most 300 characters').nullable().optional(),
});

export type BanMemberInput = z.infer<typeof banMemberSchema>;
