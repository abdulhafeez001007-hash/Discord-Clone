import type { UserStatus } from '../schemas/auth.js';

export interface MessageAuthor {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  status: UserStatus;
}

export interface MessageReplySnippet {
  id: string;
  content: string;
  deletedAt: string | null;
  author: MessageAuthor | null;
}

export interface MessageAttachmentItem {
  id: string;
  fileName: string;
  fileUrl: string;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
}

export interface MessageReactionSummary {
  emoji: string;
  count: number;
  reactedByMe: boolean;
}

export interface MessageItem {
  id: string;
  channelId: string | null;
  conversationId: string | null;
  authorId: string | null;
  replyToId: string | null;
  content: string;
  isEdited: boolean;
  isPinned: boolean;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  author: MessageAuthor | null;
  replyTo: MessageReplySnippet | null;
  attachments: MessageAttachmentItem[];
  reactions: MessageReactionSummary[];
}

export interface MessageHistoryPage {
  messages: MessageItem[];
  hasMore: boolean;
  nextCursor: string | null;
}

export interface ChannelUnreadSummary {
  channelId: string;
  unreadCount: number;
}

export const SOCKET_EVENTS = {
  CHANNEL_JOIN: 'channel:join',
  CHANNEL_LEAVE: 'channel:leave',
  DM_JOIN: 'dm:join',
  DM_LEAVE: 'dm:leave',
  MESSAGE_NEW: 'message:new',
  MESSAGE_UPDATED: 'message:updated',
  MESSAGE_DELETED: 'message:deleted',
  REACTION_UPDATE: 'reaction:update',
  TYPING_START: 'typing:start',
  TYPING_STOP: 'typing:stop',
  TYPING_UPDATE: 'typing:update',
  PRESENCE_SET: 'presence:set',
  PRESENCE_UPDATE: 'presence:update',
  CHANNEL_UNREAD_INCREMENT: 'channel:unread_increment',
  NOTIFICATION_NEW: 'notification:new',
  CALL_INCOMING: 'call:incoming',
  CALL_PARTICIPANTS_UPDATE: 'call:participants_update',
} as const;

export interface TypingUpdatePayload {
  channelId: string | null;
  conversationId: string | null;
  userId: string;
  username: string;
  displayName: string;
  isTyping: boolean;
}

export interface PresenceUpdatePayload {
  userId: string;
  status: UserStatus;
  customStatus?: string | null;
}

export interface MessageDeletedPayload {
  messageId: string;
  channelId: string | null;
  conversationId: string | null;
}
