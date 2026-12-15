import { pgEnum } from 'drizzle-orm/pg-core';

export const userStatusEnum = pgEnum('user_status', ['online', 'idle', 'dnd', 'offline']);

export const channelTypeEnum = pgEnum('channel_type', ['text', 'voice', 'announcement']);

export const overrideTargetTypeEnum = pgEnum('override_target_type', ['role', 'member']);

export const conversationTypeEnum = pgEnum('conversation_type', ['dm', 'group_dm']);

export const friendshipStatusEnum = pgEnum('friendship_status', [
  'pending',
  'accepted',
  'blocked',
]);

export const notificationTypeEnum = pgEnum('notification_type', [
  'mention',
  'reply',
  'dm',
  'friend_request',
  'friend_accepted',
  'server_invite',
  'incoming_call',
]);

export const voiceSessionStatusEnum = pgEnum('voice_session_status', ['active', 'ended']);
