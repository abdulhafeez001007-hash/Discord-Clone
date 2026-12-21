'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import {
  AlertCircle,
  ArrowDown,
  CornerUpLeft,
  FileText,
  Hash,
  Loader2,
  Lock,
  Megaphone,
  Paperclip,
  Pencil,
  Pin,
  SendHorizontal,
  SmilePlus,
  Trash2,
  X,
} from 'lucide-react';
import {
  PERMISSIONS,
  SOCKET_EVENTS,
  hasPermission,
  type AttachmentPayload,
  type ChannelPreview,
  type DirectConversationItem,
  type MessageDeletedPayload,
  type MessageHistoryPage,
  type MessageItem,
  type MessageReactionSummary,
  type ReactionUpdatePayload,
  type TypingUpdatePayload,
} from '@aether/shared';
import { API_BASE_URL, apiRequest, apiUpload, ApiRequestError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { UserAvatar } from '@/components/ui/user-avatar';

const QUICK_EMOJIS = ['👍', '❤️', '🔥', '😂', '🎉', '👀', '🚀', '✅'];

export type ChatTarget =
  | { kind: 'channel'; channel: ChannelPreview }
  | { kind: 'dm'; conversation: DirectConversationItem };

interface ChannelChatProps {
  target: ChatTarget;
  currentUserId: string;
  accessToken: string;
  socket: Socket | null;
  pinnedModalOpen: boolean;
  onClosePinnedModal: () => void;
  onTargetRead: (targetId: string) => void;
  onBanned?: (serverId: string, code: 'AUTO_BANNED' | 'USER_BANNED', message: string) => void;
}

function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();
  const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (isToday) return `Today at ${timeStr}`;
  return `${date.toLocaleDateString([], { month: 'short', day: 'numeric' })} ${timeStr}`;
}

function formatCompactTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ChannelChat({
  target,
  currentUserId,
  accessToken,
  socket,
  pinnedModalOpen,
  onClosePinnedModal,
  onTargetRead,
  onBanned,
}: ChannelChatProps) {
  const targetId = target.kind === 'channel' ? target.channel.id : target.conversation.id;
  const isChannel = target.kind === 'channel';

  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [draft, setDraft] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<AttachmentPayload[]>([]);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<MessageItem | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [reactionPickerMsgId, setReactionPickerMsgId] = useState<string | null>(null);
  const [typingUsers, setTypingUsers] = useState<
    Record<string, { displayName: string; expiresAt: number }>
  >({});
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const [pinnedMessages, setPinnedMessages] = useState<MessageItem[]>([]);
  const [pinnedLoading, setPinnedLoading] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const bottomAnchorRef = useRef<HTMLDivElement | null>(null);
  const lastTypingEmitRef = useRef<number>(0);
  const typingStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const perms = useMemo(
    () => (isChannel ? BigInt(target.channel.myPermissions) : BigInt(0)),
    [isChannel, target],
  );
  const canSend = isChannel ? hasPermission(perms, PERMISSIONS.SEND_MESSAGES) : true;
  const canAttach = isChannel ? hasPermission(perms, PERMISSIONS.ATTACH_FILES) : true;
  const canReact = isChannel ? hasPermission(perms, PERMISSIONS.ADD_REACTIONS) : true;
  const canManageMessages = isChannel ? hasPermission(perms, PERMISSIONS.MANAGE_MESSAGES) : false;

  const targetTitle = useMemo(() => {
    if (target.kind === 'channel') return `#${target.channel.name}`;
    if (target.conversation.name) return target.conversation.name;
    const other = target.conversation.members.find((m) => m.id !== currentUserId);
    return other ? `@${other.username}` : 'Direct Message';
  }, [target, currentUserId]);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'auto') => {
    bottomAnchorRef.current?.scrollIntoView({ behavior });
  }, []);

  const markRead = useCallback(
    async (lastMessageId?: string) => {
      try {
        const path = isChannel
          ? `/api/v1/channels/${targetId}/read`
          : `/api/v1/dms/${targetId}/read`;
        await apiRequest(path, {
          method: 'POST',
          accessToken,
          body: lastMessageId ? { lastReadMessageId: lastMessageId } : {},
        });
        onTargetRead(targetId);
      } catch {
        // Non-fatal
      }
    },
    [isChannel, targetId, accessToken, onTargetRead],
  );

  // Load initial message history
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setMessages([]);
    setReplyTo(null);
    setEditingId(null);
    setPendingAttachments([]);
    setTypingUsers({});

    const path = isChannel
      ? `/api/v1/channels/${targetId}/messages?limit=50`
      : `/api/v1/dms/${targetId}/messages?limit=50`;

    apiRequest<MessageHistoryPage>(path, { accessToken })
      .then((page) => {
        if (!active) return;
        setMessages(page.messages);
        setHasMore(page.hasMore);
        setNextCursor(page.nextCursor);
        const lastMsg = page.messages[page.messages.length - 1];
        void markRead(lastMsg?.id);
        setTimeout(() => scrollToBottom('auto'), 40);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof ApiRequestError ? err.message : 'Unable to load messages.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isChannel, targetId, accessToken, markRead, scrollToBottom]);

  // Socket.IO room subscription & real-time events
  useEffect(() => {
    if (!socket) return;

    const joinRoom = () => {
      if (isChannel) {
        socket.emit(SOCKET_EVENTS.CHANNEL_JOIN, { channelId: targetId });
      } else {
        socket.emit(SOCKET_EVENTS.DM_JOIN, { conversationId: targetId });
      }
    };

    joinRoom();
    socket.on('connect', joinRoom);

    const matchesTarget = (chId: string | null, convId: string | null) =>
      isChannel ? chId === targetId : convId === targetId;

    const onNewMessage = (incoming: MessageItem) => {
      if (!matchesTarget(incoming.channelId, incoming.conversationId)) return;

      const el = scrollContainerRef.current;
      const isNearBottom = el ? el.scrollHeight - el.scrollTop - el.clientHeight < 140 : true;

      setMessages((prev) => {
        if (prev.some((m) => m.id === incoming.id)) return prev;
        return [...prev, incoming];
      });

      setTypingUsers((prev) => {
        if (!incoming.authorId || !prev[incoming.authorId]) return prev;
        const copy = { ...prev };
        delete copy[incoming.authorId];
        return copy;
      });

      if (incoming.authorId !== currentUserId) {
        void markRead(incoming.id);
      }

      if (isNearBottom) {
        setTimeout(() => scrollToBottom('smooth'), 20);
      }
    };

    const onUpdatedMessage = (updated: MessageItem) => {
      if (!matchesTarget(updated.channelId, updated.conversationId)) return;
      setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    };

    const onDeletedMessage = (payload: MessageDeletedPayload) => {
      if (!matchesTarget(payload.channelId, payload.conversationId)) return;
      setMessages((prev) => prev.filter((m) => m.id !== payload.messageId));
    };

    const onReactionUpdate = (payload: ReactionUpdatePayload) => {
      if (!matchesTarget(payload.channelId, payload.conversationId)) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === payload.messageId ? { ...m, reactions: payload.reactions } : m,
        ),
      );
    };

    const onTypingUpdate = (payload: TypingUpdatePayload) => {
      if (!matchesTarget(payload.channelId, payload.conversationId) || payload.userId === currentUserId) {
        return;
      }
      setTypingUsers((prev) => {
        const copy = { ...prev };
        if (payload.isTyping) {
          copy[payload.userId] = {
            displayName: payload.displayName,
            expiresAt: Date.now() + 4500,
          };
        } else {
          delete copy[payload.userId];
        }
        return copy;
      });
    };

    socket.on(SOCKET_EVENTS.MESSAGE_NEW, onNewMessage);
    socket.on(SOCKET_EVENTS.MESSAGE_UPDATED, onUpdatedMessage);
    socket.on(SOCKET_EVENTS.MESSAGE_DELETED, onDeletedMessage);
    socket.on(SOCKET_EVENTS.REACTION_UPDATE, onReactionUpdate);
    socket.on(SOCKET_EVENTS.TYPING_UPDATE, onTypingUpdate);

    return () => {
      if (isChannel) {
        socket.emit(SOCKET_EVENTS.CHANNEL_LEAVE, { channelId: targetId });
      } else {
        socket.emit(SOCKET_EVENTS.DM_LEAVE, { conversationId: targetId });
      }
      socket.off('connect', joinRoom);
      socket.off(SOCKET_EVENTS.MESSAGE_NEW, onNewMessage);
      socket.off(SOCKET_EVENTS.MESSAGE_UPDATED, onUpdatedMessage);
      socket.off(SOCKET_EVENTS.MESSAGE_DELETED, onDeletedMessage);
      socket.off(SOCKET_EVENTS.REACTION_UPDATE, onReactionUpdate);
      socket.off(SOCKET_EVENTS.TYPING_UPDATE, onTypingUpdate);
    };
  }, [socket, isChannel, targetId, currentUserId, markRead, scrollToBottom]);

  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now();
      setTypingUsers((prev) => {
        const entries = Object.entries(prev).filter(([, info]) => info.expiresAt > now);
        if (entries.length === Object.keys(prev).length) return prev;
        return Object.fromEntries(entries);
      });
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!pinnedModalOpen || !isChannel) return;
    let active = true;
    setPinnedLoading(true);
    apiRequest<MessageItem[]>(`/api/v1/channels/${targetId}/messages/pinned`, {
      accessToken,
    })
      .then((list) => {
        if (active) setPinnedMessages(list);
      })
      .catch(() => {
        if (active) setPinnedMessages([]);
      })
      .finally(() => {
        if (active) setPinnedLoading(false);
      });
    return () => {
      active = false;
    };
  }, [pinnedModalOpen, isChannel, targetId, accessToken]);

  async function handleLoadOlder() {
    if (!hasMore || !nextCursor || loadingOlder) return;
    const container = scrollContainerRef.current;
    const prevScrollHeight = container?.scrollHeight ?? 0;

    setLoadingOlder(true);
    try {
      const basePath = isChannel
        ? `/api/v1/channels/${targetId}/messages`
        : `/api/v1/dms/${targetId}/messages`;
      const page = await apiRequest<MessageHistoryPage>(
        `${basePath}?before=${nextCursor}&limit=50`,
        { accessToken },
      );
      setMessages((prev) => [...page.messages, ...prev]);
      setHasMore(page.hasMore);
      setNextCursor(page.nextCursor);

      requestAnimationFrame(() => {
        if (container) {
          container.scrollTop = container.scrollHeight - prevScrollHeight;
        }
      });
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to load older messages.');
    } finally {
      setLoadingOlder(false);
    }
  }

  function handleDraftChange(value: string) {
    setDraft(value);
    if (!socket || !canSend) return;

    const payload = isChannel ? { channelId: targetId } : { conversationId: targetId };
    const now = Date.now();
    if (value.trim().length > 0 && now - lastTypingEmitRef.current > 2500) {
      socket.emit(SOCKET_EVENTS.TYPING_START, payload);
      lastTypingEmitRef.current = now;
    }

    if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current);
    typingStopTimerRef.current = setTimeout(() => {
      socket.emit(SOCKET_EVENTS.TYPING_STOP, payload);
      lastTypingEmitRef.current = 0;
    }, 3000);
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || pendingAttachments.length >= 5) return;

    setUploadingFile(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const uploaded = await apiUpload<AttachmentPayload>(
        '/api/v1/attachments/upload',
        fd,
        accessToken,
      );
      setPendingAttachments((prev) => [...prev, uploaded]);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'File upload failed.');
    } finally {
      setUploadingFile(false);
    }
  }

  async function handleSend() {
    const content = draft.trim();
    if ((!content && pendingAttachments.length === 0) || sending || !canSend) return;

    setSending(true);
    setError(null);
    try {
      const path = isChannel
        ? `/api/v1/channels/${targetId}/messages`
        : `/api/v1/dms/${targetId}/messages`;

      const sent = await apiRequest<MessageItem>(path, {
        method: 'POST',
        accessToken,
        body: {
          content,
          replyToId: replyTo?.id ?? null,
          attachments: pendingAttachments,
        },
      });

      setDraft('');
      setPendingAttachments([]);
      setReplyTo(null);
      if (socket) {
        const payload = isChannel ? { channelId: targetId } : { conversationId: targetId };
        socket.emit(SOCKET_EVENTS.TYPING_STOP, payload);
        lastTypingEmitRef.current = 0;
      }

      setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
      setTimeout(() => scrollToBottom('smooth'), 20);
    } catch (err) {
      if (
        isChannel &&
        err instanceof ApiRequestError &&
        err.status === 403 &&
        (err.code === 'AUTO_BANNED' || err.code === 'USER_BANNED')
      ) {
        onBanned?.(target.channel.serverId, err.code, err.message);
        return;
      }
      setError(err instanceof ApiRequestError ? err.message : 'Failed to send message.');
    } finally {
      setSending(false);
    }
  }

  async function handleSaveEdit(messageId: string) {
    const content = editDraft.trim();
    if (!content) return;
    setError(null);
    try {
      const updated = await apiRequest<MessageItem>(`/api/v1/messages/${messageId}`, {
        method: 'PATCH',
        accessToken,
        body: { content },
      });
      setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      setEditingId(null);
      setEditDraft('');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to edit message.');
    }
  }

  async function handleDelete(messageId: string) {
    setError(null);
    try {
      await apiRequest(`/api/v1/messages/${messageId}`, {
        method: 'DELETE',
        accessToken,
      });
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to delete message.');
    }
  }

  async function handleTogglePin(messageId: string) {
    setError(null);
    try {
      const updated = await apiRequest<MessageItem>(`/api/v1/messages/${messageId}/pin`, {
        method: 'POST',
        accessToken,
      });
      setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to update pin.');
    }
  }

  async function handleToggleReaction(messageId: string, emoji: string) {
    if (!canReact) return;
    setReactionPickerMsgId(null);
    try {
      const updated = await apiRequest<MessageReactionSummary[]>(
        `/api/v1/messages/${messageId}/reactions`,
        {
          method: 'POST',
          accessToken,
          body: { emoji },
        },
      );
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, reactions: updated } : m)),
      );
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Could not update reaction.');
    }
  }

  function handleScroll() {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distance > 220);
  }

  const activeTypers = Object.values(typingUsers).map((t) => t.displayName);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {error && (
        <div className="mx-4 mt-2 flex items-center justify-between gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          <span className="flex items-center gap-2">
            <AlertCircle className="size-3.5 shrink-0" />
            {error}
          </span>
          <button type="button" onClick={() => setError(null)}>
            <X className="size-3.5" />
          </button>
        </div>
      )}

      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="flex-1 space-y-1 overflow-y-auto px-4 py-4"
      >
        {hasMore && (
          <div className="flex justify-center pb-3">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void handleLoadOlder()}
              disabled={loadingOlder}
            >
              {loadingOlder ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  Loading history...
                </>
              ) : (
                'Load older messages'
              )}
            </Button>
          </div>
        )}

        {!hasMore && !loading && (
          <div className="mb-6 border-b border-orange-500/20 pb-5 pt-2">
            <div className="mb-3 flex size-14 items-center justify-center rounded-full bg-gradient-to-br from-orange-500 to-amber-600 text-white shadow-lg shadow-orange-500/25">
              {isChannel ? (
                target.channel.type === 'announcement' ? (
                  <Megaphone className="size-7" />
                ) : (
                  <Hash className="size-7" />
                )
              ) : (
                <span className="text-2xl font-bold">@</span>
              )}
            </div>
            <h2 className="flex items-center gap-2 text-xl font-bold text-zinc-50">
              {isChannel ? `Welcome to ${targetTitle}!` : targetTitle}
              {isChannel && target.channel.isPrivate && (
                <Lock className="size-4 text-orange-400" />
              )}
            </h2>
            <p className="mt-1 text-xs text-zinc-400">
              {isChannel
                ? target.channel.topic || `This is the start of the ${targetTitle} channel.`
                : `This is the beginning of your private conversation with ${targetTitle}.`}
            </p>
          </div>
        )}

        {loading ? (
          <div className="space-y-4 py-4">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="flex items-start gap-3">
                <div className="size-9 animate-pulse rounded-full bg-zinc-800" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-32 animate-pulse rounded bg-zinc-800" />
                  <div className="h-4 w-3/4 animate-pulse rounded bg-zinc-800/70" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          messages.map((msg, index) => {
            const prev = index > 0 ? messages[index - 1] : null;
            const sameAuthor = Boolean(prev && prev.authorId === msg.authorId);
            const withinFiveMinutes = Boolean(
              prev &&
                new Date(msg.createdAt).getTime() - new Date(prev.createdAt).getTime() <
                  5 * 60 * 1000,
            );
            const isGrouped = sameAuthor && withinFiveMinutes && !msg.replyTo;
            const isAuthor = msg.authorId === currentUserId;
            const authorName = msg.author?.displayName ?? 'Deleted User';

            return (
              <div
                key={msg.id}
                className={`group relative rounded-md px-2 py-1 hover:bg-zinc-800/35 ${
                  isGrouped ? 'mt-0' : 'mt-3 pt-1.5'
                } ${msg.isPinned ? 'border-l-2 border-amber-500/70 bg-amber-500/5' : ''}`}
              >
                {msg.replyTo && (
                  <div className="mb-1 ml-11 flex items-center gap-2 text-xs text-zinc-400">
                    <CornerUpLeft className="size-3 shrink-0 text-indigo-400" />
                    <span className="font-medium text-indigo-300">
                      @{msg.replyTo.author?.username ?? 'user'}
                    </span>
                    <span className="truncate opacity-80">
                      {msg.replyTo.deletedAt ? 'Original message deleted' : msg.replyTo.content}
                    </span>
                  </div>
                )}

                <div className="flex items-start gap-3">
                  {isGrouped ? (
                    <span
                      title={formatMessageTime(msg.createdAt)}
                      className="w-9 shrink-0 pt-0.5 text-right text-[10px] text-zinc-500 opacity-0 group-hover:opacity-100"
                    >
                      {formatCompactTime(msg.createdAt)}
                    </span>
                  ) : (
                    <UserAvatar
                      name={authorName}
                      avatarUrl={msg.author?.avatarUrl}
                      status={msg.author?.status ?? 'offline'}
                      showStatus={false}
                      size="md"
                    />
                  )}

                  <div className="min-w-0 flex-1">
                    {!isGrouped && (
                      <div className="flex items-baseline gap-2">
                        <span className="text-sm font-semibold text-zinc-100">{authorName}</span>
                        <span
                          title={new Date(msg.createdAt).toLocaleString()}
                          className="text-[11px] text-zinc-500"
                        >
                          {formatMessageTime(msg.createdAt)}
                        </span>
                        {msg.isPinned && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-amber-400">
                            <Pin className="size-2.5" />
                            Pinned
                          </span>
                        )}
                      </div>
                    )}

                    {editingId === msg.id ? (
                      <div className="mt-1 space-y-1.5">
                        <textarea
                          rows={2}
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              void handleSaveEdit(msg.id);
                            } else if (e.key === 'Escape') {
                              setEditingId(null);
                            }
                          }}
                          className="w-full rounded-md border border-indigo-500 bg-[#111216] px-2.5 py-1.5 text-sm text-zinc-100 focus:outline-none"
                          autoFocus
                        />
                        <div className="flex items-center gap-2 text-[11px] text-zinc-400">
                          <span>Press Enter to save, Esc to cancel</span>
                          <button
                            type="button"
                            onClick={() => void handleSaveEdit(msg.id)}
                            className="font-semibold text-indigo-400 hover:underline"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="text-zinc-400 hover:underline"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      msg.content && (
                        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-zinc-200">
                          {msg.content}
                          {msg.isEdited && (
                            <span className="ml-1.5 text-[10px] text-zinc-500">(edited)</span>
                          )}
                        </p>
                      )
                    )}

                    {/* Attachments */}
                    {msg.attachments.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {msg.attachments.map((att) => {
                          const isImage = att.mimeType.startsWith('image/');
                          const safeHref = att.fileUrl || `${API_BASE_URL}/api/v1/attachments/${att.id}`;
                          return isImage ? (
                            <a
                              key={att.id}
                              href={safeHref}
                              target="_blank"
                              rel="noreferrer"
                              className="block max-w-xs overflow-hidden rounded-lg border border-zinc-800 bg-[#111216]"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={safeHref}
                                alt={att.fileName}
                                className="max-h-60 w-auto object-contain"
                              />
                            </a>
                          ) : (
                            <a
                              key={att.id}
                              href={safeHref}
                              target="_blank"
                              rel="noreferrer"
                              className="flex items-center gap-2.5 rounded-lg border border-zinc-800 bg-[#111216] px-3 py-2 text-xs hover:border-indigo-500/50"
                            >
                              <FileText className="size-4 text-indigo-400" />
                              <div>
                                <p className="font-medium text-indigo-300">{att.fileName}</p>
                                <p className="text-[10px] text-zinc-500">
                                  {formatBytes(att.sizeBytes)}
                                </p>
                              </div>
                            </a>
                          );
                        })}
                      </div>
                    )}

                    {/* Reactions */}
                    {msg.reactions.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {msg.reactions.map((r) => (
                          <button
                            key={r.emoji}
                            type="button"
                            onClick={() => void handleToggleReaction(msg.id, r.emoji)}
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors ${
                              r.reactedByMe
                                ? 'border-indigo-500/60 bg-indigo-500/20 text-indigo-200'
                                : 'border-zinc-800 bg-[#111216] text-zinc-300 hover:border-zinc-700'
                            }`}
                          >
                            <span>{r.emoji}</span>
                            <span className="text-[11px] font-medium">{r.count}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Hover Action Bar */}
                {editingId !== msg.id && (
                  <div className="absolute -top-3 right-2 hidden items-center gap-0.5 rounded-md border border-zinc-800 bg-[#111216] p-0.5 shadow-lg group-hover:flex">
                    {canReact && (
                      <button
                        type="button"
                        title="Add Reaction"
                        onClick={() =>
                          setReactionPickerMsgId((prev) => (prev === msg.id ? null : msg.id))
                        }
                        className="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                      >
                        <SmilePlus className="size-3.5" />
                      </button>
                    )}
                    {canSend && (
                      <button
                        type="button"
                        title="Reply"
                        onClick={() => setReplyTo(msg)}
                        className="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                      >
                        <CornerUpLeft className="size-3.5" />
                      </button>
                    )}
                    {isAuthor && (
                      <button
                        type="button"
                        title="Edit"
                        onClick={() => {
                          setEditingId(msg.id);
                          setEditDraft(msg.content);
                        }}
                        className="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                      >
                        <Pencil className="size-3.5" />
                      </button>
                    )}
                    {isChannel && canManageMessages && (
                      <button
                        type="button"
                        title={msg.isPinned ? 'Unpin' : 'Pin'}
                        onClick={() => void handleTogglePin(msg.id)}
                        className="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-amber-300"
                      >
                        <Pin className="size-3.5" />
                      </button>
                    )}
                    {(isAuthor || canManageMessages) && (
                      <button
                        type="button"
                        title="Delete"
                        onClick={() => void handleDelete(msg.id)}
                        className="rounded p-1.5 text-zinc-400 hover:bg-rose-500/15 hover:text-rose-400"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                  </div>
                )}

                {reactionPickerMsgId === msg.id && (
                  <div className="absolute right-2 top-6 z-20 flex gap-1 rounded-lg border border-zinc-800 bg-[#111216] p-1.5 shadow-xl">
                    {QUICK_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => void handleToggleReaction(msg.id, em)}
                        className="rounded p-1 text-base hover:bg-zinc-800"
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}

        <div ref={bottomAnchorRef} />
      </div>

      {showScrollBottom && (
        <button
          type="button"
          onClick={() => scrollToBottom('smooth')}
          className="absolute bottom-24 right-6 inline-flex items-center gap-1.5 rounded-full border border-indigo-500/40 bg-[#16181f] px-3 py-1.5 text-xs font-medium text-indigo-300 shadow-lg hover:bg-indigo-600 hover:text-white"
        >
          <ArrowDown className="size-3.5" />
          Jump to latest
        </button>
      )}

      {/* Composer */}
      <div className="shrink-0 px-4 pb-4 pt-1">
        <div className="mb-1 flex h-5 items-center justify-between text-[11px] text-zinc-400">
          <span>
            {activeTypers.length > 0 && (
              <span className="inline-flex items-center gap-1.5 text-indigo-300">
                <span className="flex gap-0.5">
                  <span className="size-1.5 animate-bounce rounded-full bg-indigo-400" />
                  <span className="size-1.5 animate-bounce rounded-full bg-indigo-400 [animation-delay:150ms]" />
                  <span className="size-1.5 animate-bounce rounded-full bg-indigo-400 [animation-delay:300ms]" />
                </span>
                {activeTypers.length === 1
                  ? `${activeTypers[0]} is typing...`
                  : `${activeTypers.slice(0, 2).join(', ')} are typing...`}
              </span>
            )}
          </span>
          {isChannel && target.channel.slowmodeSeconds > 0 && (
            <span className="text-zinc-500">Slowmode: {target.channel.slowmodeSeconds}s</span>
          )}
        </div>

        {pendingAttachments.length > 0 && (
          <div className="flex flex-wrap gap-2 rounded-t-lg border border-b-0 border-zinc-800 bg-[#16181f] px-3 py-2">
            {pendingAttachments.map((att) => (
              <div
                key={att.storagePath}
                className="flex items-center gap-2 rounded-md border border-zinc-700 bg-[#111216] px-2.5 py-1 text-xs"
              >
                <FileText className="size-3.5 text-indigo-400" />
                <span className="max-w-[160px] truncate text-zinc-200">{att.fileName}</span>
                <button
                  type="button"
                  onClick={() =>
                    setPendingAttachments((prev) =>
                      prev.filter((p) => p.storagePath !== att.storagePath),
                    )
                  }
                  className="text-zinc-400 hover:text-rose-400"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {replyTo && (
          <div className="flex items-center justify-between border border-b-0 border-zinc-800 bg-[#16181f] px-3 py-1.5 text-xs text-zinc-300">
            <span className="truncate">
              Replying to{' '}
              <strong className="text-indigo-300">
                {replyTo.author?.displayName ?? 'User'}
              </strong>
              : {replyTo.content || 'Attachment'}
            </span>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              className="ml-2 text-zinc-400 hover:text-zinc-100"
            >
              <X className="size-3.5" />
            </button>
          </div>
        )}

        {canSend ? (
          <div
            className={`flex items-end gap-2 border border-orange-500/25 bg-[#120e0c] px-3 py-2 shadow-inner ${
              replyTo || pendingAttachments.length > 0 ? 'rounded-b-xl' : 'rounded-xl'
            }`}
          >
            {canAttach && (
              <label
                title="Attach file"
                className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
              >
                {uploadingFile ? (
                  <Loader2 className="size-4 animate-spin text-indigo-400" />
                ) : (
                  <Paperclip className="size-4" />
                )}
                <input
                  type="file"
                  onChange={(e) => void handleFileSelect(e)}
                  className="hidden"
                  disabled={uploadingFile || sending}
                />
              </label>
            )}

            <textarea
              rows={1}
              placeholder={`Message ${targetTitle}`}
              value={draft}
              onChange={(e) => handleDraftChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              disabled={sending}
              className="max-h-36 min-h-[24px] flex-1 resize-none bg-transparent py-1 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
            />
            <Button
              type="button"
              size="icon"
              disabled={sending || (!draft.trim() && pendingAttachments.length === 0)}
              onClick={() => void handleSend()}
              className="size-8 shrink-0"
              aria-label="Send message"
            >
              {sending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <SendHorizontal className="size-4" />
              )}
            </Button>
          </div>
        ) : (
          <div className="rounded-lg border border-zinc-800 bg-[#16181f] px-4 py-2.5 text-center text-xs text-zinc-500">
            You do not have permission to send messages in {targetTitle}.
          </div>
        )}
      </div>

      {isChannel && (
        <Modal
          open={pinnedModalOpen}
          onClose={onClosePinnedModal}
          title={`Pinned Messages in ${targetTitle}`}
          description="Important messages pinned by moderators."
        >
          {pinnedLoading ? (
            <div className="h-24 animate-pulse rounded-lg bg-zinc-800/60" />
          ) : pinnedMessages.length === 0 ? (
            <div className="rounded-lg border border-zinc-800 bg-[#111216] p-6 text-center text-xs text-zinc-400">
              No pinned messages in this channel yet.
            </div>
          ) : (
            <div className="space-y-3">
              {pinnedMessages.map((pm) => (
                <div
                  key={pm.id}
                  className="rounded-lg border border-zinc-800 bg-[#111216] p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-zinc-100">
                      {pm.author?.displayName ?? 'User'}
                    </span>
                    <span className="text-zinc-500">{formatMessageTime(pm.createdAt)}</span>
                  </div>
                  <p className="mt-1.5 whitespace-pre-wrap text-zinc-300">{pm.content}</p>
                </div>
              ))}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
