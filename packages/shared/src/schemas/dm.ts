import { z } from 'zod';

export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024; // 25 MB

export const ALLOWED_ATTACHMENT_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
  'application/zip',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'audio/mpeg',
  'audio/wav',
  'audio/ogg',
  'video/mp4',
  'video/webm',
] as const;

export const createDmSchema = z.object({
  recipientId: z.string().uuid('Invalid recipient user ID'),
});

export type CreateDmInput = z.infer<typeof createDmSchema>;

export const createGroupDmSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  memberIds: z
    .array(z.string().uuid())
    .min(1, 'Select at least 1 other user')
    .max(15, 'Group DMs support up to 15 members'),
});

export type CreateGroupDmInput = z.infer<typeof createGroupDmSchema>;

export const toggleReactionSchema = z.object({
  emoji: z.string().trim().min(1, 'Emoji is required').max(32, 'Invalid emoji'),
});

export type ToggleReactionInput = z.infer<typeof toggleReactionSchema>;

export const attachmentPayloadSchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  fileUrl: z.string().url(),
  storagePath: z.string().min(1).max(500),
  mimeType: z.string().min(1).max(120),
  sizeBytes: z.number().int().min(1).max(MAX_ATTACHMENT_BYTES),
});

export type AttachmentPayload = z.infer<typeof attachmentPayloadSchema>;
