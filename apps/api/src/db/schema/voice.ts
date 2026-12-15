import { sql } from 'drizzle-orm';
import { boolean, check, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { voiceSessionStatusEnum } from './enums.js';
import { profiles } from './users.js';
import { channels } from './channels.js';
import { directConversations } from './messaging.js';

export const voiceSessions = pgTable(
  'voice_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roomName: text('room_name').notNull(),
    channelId: uuid('channel_id').references(() => channels.id, { onDelete: 'cascade' }),
    conversationId: uuid('conversation_id').references(() => directConversations.id, {
      onDelete: 'cascade',
    }),
    initiatedBy: uuid('initiated_by').references(() => profiles.id, { onDelete: 'set null' }),
    isVideo: boolean('is_video').notNull().default(false),
    status: voiceSessionStatusEnum('status').notNull().default('active'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
  },
  (table) => [
    index('voice_sessions_room_status_idx').on(table.roomName, table.status),
    index('voice_sessions_channel_idx').on(table.channelId, table.status),
    index('voice_sessions_conversation_idx').on(table.conversationId, table.status),
    check(
      'voice_sessions_single_target_check',
      sql`(${table.channelId} IS NOT NULL AND ${table.conversationId} IS NULL) OR (${table.channelId} IS NULL AND ${table.conversationId} IS NOT NULL)`,
    ),
  ],
);

export const voiceParticipants = pgTable(
  'voice_participants',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => voiceSessions.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    isMuted: boolean('is_muted').notNull().default(false),
    isCameraOn: boolean('is_camera_on').notNull().default(false),
    isScreenSharing: boolean('is_screen_sharing').notNull().default(false),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
    leftAt: timestamp('left_at', { withTimezone: true }),
  },
  (table) => [
    index('voice_participants_session_idx').on(table.sessionId, table.leftAt),
    index('voice_participants_user_idx').on(table.userId),
  ],
);
