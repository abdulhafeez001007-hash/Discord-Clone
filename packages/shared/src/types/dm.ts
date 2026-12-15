import type { MessageAuthor, MessageReactionSummary } from './message.js';

export interface DirectConversationItem {
  id: string;
  type: 'dm' | 'group_dm';
  name: string | null;
  iconUrl: string | null;
  ownerId: string | null;
  lastMessageAt: string | null;
  unreadCount: number;
  members: MessageAuthor[];
}

export type NotificationType =
  | 'mention'
  | 'reply'
  | 'dm'
  | 'friend_request'
  | 'friend_accepted'
  | 'server_invite'
  | 'incoming_call';

export interface NotificationItem {
  id: string;
  userId: string;
  actorId: string | null;
  type: NotificationType;
  title: string;
  body: string;
  metadata: Record<string, unknown>;
  isRead: boolean;
  createdAt: string;
  actor: MessageAuthor | null;
}

export interface ReactionUpdatePayload {
  messageId: string;
  channelId: string | null;
  conversationId: string | null;
  reactions: MessageReactionSummary[];
}
