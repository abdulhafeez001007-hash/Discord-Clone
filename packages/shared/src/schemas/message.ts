import { z } from 'zod';
import { attachmentPayloadSchema } from './dm.js';

export const sendMessageSchema = z
  .object({
    content: z.string().trim().max(4000, 'Message must be at most 4000 characters').default(''),
    replyToId: z.string().uuid().nullable().optional().default(null),
    attachments: z.array(attachmentPayloadSchema).max(5).optional().default([]),
  })
  .refine((val) => val.content.length > 0 || val.attachments.length > 0, {
    message: 'Message must contain text or at least one attachment',
    path: ['content'],
  });

export type SendMessageInput = z.infer<typeof sendMessageSchema>;

export const editMessageSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty')
    .max(4000, 'Message must be at most 4000 characters'),
});

export type EditMessageInput = z.infer<typeof editMessageSchema>;

export const messageHistoryQuerySchema = z.object({
  before: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(50),
});

export type MessageHistoryQuery = z.infer<typeof messageHistoryQuerySchema>;

export const searchMessagesQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(1, 'Search query is required')
    .max(100, 'Search query is too long'),
  channelId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(50).optional().default(25),
});

export type SearchMessagesQuery = z.infer<typeof searchMessagesQuerySchema>;

export const markReadSchema = z.object({
  lastReadMessageId: z.string().uuid().nullable().optional(),
});

export type MarkReadInput = z.infer<typeof markReadSchema>;
