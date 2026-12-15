import type { Server as SocketIOServer } from 'socket.io';
import {
  SOCKET_EVENTS,
  type MessageDeletedPayload,
  type MessageItem,
  type NotificationItem,
  type PresenceUpdatePayload,
  type ReactionUpdatePayload,
} from '@aether/shared';

let ioInstance: SocketIOServer | null = null;

export function setSocketServer(io: SocketIOServer): void {
  ioInstance = io;
}

export function getSocketServer(): SocketIOServer | null {
  return ioInstance;
}

export function emitChannelMessage(channelId: string, message: MessageItem): void {
  ioInstance?.to(`channel:${channelId}`).emit(SOCKET_EVENTS.MESSAGE_NEW, message);
}

export function emitDmMessage(
  conversationId: string,
  memberUserIds: string[],
  message: MessageItem,
): void {
  if (!ioInstance) return;
  ioInstance.to(`dm:${conversationId}`).emit(SOCKET_EVENTS.MESSAGE_NEW, message);
  for (const uid of memberUserIds) {
    ioInstance.to(`user:${uid}`).emit(SOCKET_EVENTS.MESSAGE_NEW, message);
  }
}

export function emitChannelUnreadIncrement(
  serverId: string,
  payload: { channelId: string; authorId: string | null },
): void {
  ioInstance?.to(`server:${serverId}`).emit(SOCKET_EVENTS.CHANNEL_UNREAD_INCREMENT, payload);
}

export function emitMessageUpdated(room: string, message: MessageItem): void {
  ioInstance?.to(room).emit(SOCKET_EVENTS.MESSAGE_UPDATED, message);
}

export function emitMessageDeleted(room: string, payload: MessageDeletedPayload): void {
  ioInstance?.to(room).emit(SOCKET_EVENTS.MESSAGE_DELETED, payload);
}

export function emitReactionUpdate(room: string, payload: ReactionUpdatePayload): void {
  ioInstance?.to(room).emit(SOCKET_EVENTS.REACTION_UPDATE, payload);
}

export function emitPresenceUpdate(serverIds: string[], payload: PresenceUpdatePayload): void {
  if (!ioInstance) return;
  for (const serverId of serverIds) {
    ioInstance.to(`server:${serverId}`).emit(SOCKET_EVENTS.PRESENCE_UPDATE, payload);
  }
}

export function emitNotification(userId: string, notification: NotificationItem): void {
  ioInstance?.to(`user:${userId}`).emit(SOCKET_EVENTS.NOTIFICATION_NEW, notification);
}

export function emitIncomingCall(
  userIds: string[],
  payload: {
    sessionId: string;
    roomName: string;
    conversationId: string | null;
    channelId: string | null;
    isVideo: boolean;
    caller: { id: string; displayName: string; avatarUrl: string | null };
  },
): void {
  if (!ioInstance) return;
  for (const uid of userIds) {
    ioInstance.to(`user:${uid}`).emit(SOCKET_EVENTS.CALL_INCOMING, payload);
  }
}

export function emitCallParticipantsUpdate(
  room: string,
  payload: { sessionId: string; channelId: string | null; conversationId: string | null },
): void {
  ioInstance?.to(room).emit(SOCKET_EVENTS.CALL_PARTICIPANTS_UPDATE, payload);
}
