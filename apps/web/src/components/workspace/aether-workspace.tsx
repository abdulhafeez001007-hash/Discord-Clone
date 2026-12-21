'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Socket } from 'socket.io-client';
import {
  AlertCircle,
  Ban,
  Bell,
  ChevronDown,
  Compass,
  Crown,
  FolderPlus,
  Hash,
  Headphones,
  Link2,
  Loader2,
  Lock,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  Pencil,
  PhoneCall,
  Pin,
  Plus,
  Search,
  Settings,
  Shield,
  Sparkles,
  UserMinus,
  Users,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import {
  PERMISSIONS,
  SOCKET_EVENTS,
  hasPermission,
  type ChannelCategoryPreview,
  type ChannelPreview,
  type ChannelUnreadSummary,
  type DirectConversationItem,
  type MessageItem,
  type NotificationItem,
  type PresenceUpdatePayload,
  type RoleSummary,
  type ServerDetail,
  type ServerMemberItem,
  type ServerSummary,
  type UserProfile,
  type VoiceSessionSummary,
} from '@aether/shared';
import { apiRequest, ApiRequestError } from '@/lib/api';
import { createAuthenticatedSocket } from '@/lib/socket';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { UserAvatar } from '@/components/ui/user-avatar';
import { CallRoom } from '@/components/workspace/call-room';
import { CategoryModal } from '@/components/workspace/category-modal';
import { ChannelChat } from '@/components/workspace/channel-chat';
import { ChannelSettingsModal } from '@/components/workspace/channel-settings-modal';
import { CreateChannelModal } from '@/components/workspace/create-channel-modal';
import { CreateGroupDmModal } from '@/components/workspace/create-group-dm-modal';
import { CreateJoinServerModal } from '@/components/workspace/create-join-server-modal';
import { FriendsPanel } from '@/components/workspace/friends-panel';
import { InviteModal } from '@/components/workspace/invite-modal';
import { MemberRolesModal } from '@/components/workspace/member-roles-modal';
import { NotificationsModal } from '@/components/workspace/notifications-modal';
import { SearchMessagesModal } from '@/components/workspace/search-messages-modal';
import { ServerSettingsModal } from '@/components/workspace/server-settings-modal';
import { UserSettingsModal } from '@/components/workspace/user-settings-modal';

interface AetherWorkspaceProps {
  initialEmail: string;
}

interface ActiveCallState {
  title: string;
  target: { channelId?: string; conversationId?: string };
  initialVideo: boolean;
}

interface IncomingCallPayload {
  sessionId: string;
  roomName: string;
  conversationId: string | null;
  channelId: string | null;
  isVideo: boolean;
  caller: { id: string; displayName: string; avatarUrl: string | null };
}

export function AetherWorkspace({ initialEmail }: AetherWorkspaceProps) {
  const router = useRouter();

  const [accessToken, setAccessToken] = useState<string>('');
  const [socket, setSocket] = useState<Socket | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [servers, setServers] = useState<ServerSummary[]>([]);
  const [conversations, setConversations] = useState<DirectConversationItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const [activeServerId, setActiveServerId] = useState<string | null>(null);
  const [activeServer, setActiveServer] = useState<ServerDetail | null>(null);
  const [activeChannelId, setActiveChannelId] = useState<string | null>(null);
  const [activeDmId, setActiveDmId] = useState<string | null>(null);
  const [members, setMembers] = useState<ServerMemberItem[]>([]);
  const [unreadMap, setUnreadMap] = useState<Record<string, number>>({});

  // Voice & Video Call state
  const [activeCall, setActiveCall] = useState<ActiveCallState | null>(null);
  const [voicePreview, setVoicePreview] = useState<VoiceSessionSummary | null>(null);
  const [incomingCall, setIncomingCall] = useState<IncomingCallPayload | null>(null);

  const [bootLoading, setBootLoading] = useState(true);
  const [serverLoading, setServerLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [themeAccent, setThemeAccent] = useState<'indigo' | 'violet' | 'sky'>('indigo');

  // Responsive layout drawers & modals
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [showMemberList, setShowMemberList] = useState(true);
  const [serverMenuOpen, setServerMenuOpen] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [pinnedModalOpen, setPinnedModalOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [groupDmModalOpen, setGroupDmModalOpen] = useState(false);

  const [addServerModal, setAddServerModal] = useState<{
    open: boolean;
    tab: 'create' | 'invite' | 'discover';
  }>({ open: false, tab: 'create' });
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [serverSettingsOpen, setServerSettingsOpen] = useState(false);
  const [userSettingsOpen, setUserSettingsOpen] = useState(false);
  const [createChannelState, setCreateChannelState] = useState<{
    open: boolean;
    categoryId: string | null;
  }>({ open: false, categoryId: null });
  const [categoryModalState, setCategoryModalState] = useState<{
    open: boolean;
    category: ChannelCategoryPreview | null;
  }>({ open: false, category: null });
  const [editingChannel, setEditingChannel] = useState<ChannelPreview | null>(null);
  const [editingMemberRoles, setEditingMemberRoles] = useState<ServerMemberItem | null>(null);
  const [moderatingUserId, setModeratingUserId] = useState<string | null>(null);

  const hasInitializedServerRef = useRef(false);

  const bootstrap = useCallback(async () => {
    setBootLoading(true);
    setError(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        router.push('/login');
        return;
      }

      const token = data.session.access_token;
      setAccessToken(token);

      const [meRes, serversRes, dmsRes, notifRes] = await Promise.all([
        apiRequest<{ user: UserProfile; emailConfirmed: boolean }>('/api/v1/auth/me', {
          accessToken: token,
        }),
        apiRequest<ServerSummary[]>('/api/v1/servers', { accessToken: token }),
        apiRequest<DirectConversationItem[]>('/api/v1/dms', { accessToken: token }),
        apiRequest<NotificationItem[]>('/api/v1/notifications', { accessToken: token }),
      ]);

      setProfile(meRes.user);
      setServers(serversRes);
      setConversations(dmsRes);
      setNotifications(notifRes);
      if (serversRes.length > 0 && !hasInitializedServerRef.current) {
        hasInitializedServerRef.current = true;
        setActiveServerId(serversRes[0]!.id);
      }
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to load workspace.');
    } finally {
      setBootLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  // Connect Socket.IO when accessToken is available
  useEffect(() => {
    if (!accessToken) return;
    const sock = createAuthenticatedSocket(accessToken);
    setSocket(sock);

    const onPresenceUpdate = (payload: PresenceUpdatePayload) => {
      setMembers((prev) =>
        prev.map((m) =>
          m.userId === payload.userId
            ? {
                ...m,
                user: {
                  ...m.user,
                  status: payload.status,
                  ...(payload.customStatus !== undefined
                    ? { customStatus: payload.customStatus }
                    : {}),
                },
              }
            : m,
        ),
      );

      setConversations((prev) =>
        prev.map((conv) => ({
          ...conv,
          members: conv.members.map((m) =>
            m.id === payload.userId ? { ...m, status: payload.status } : m,
          ),
        })),
      );

      setProfile((prev) =>
        prev && prev.id === payload.userId
          ? {
              ...prev,
              status: payload.status,
              ...(payload.customStatus !== undefined
                ? { customStatus: payload.customStatus }
                : {}),
            }
          : prev,
      );
    };

    const onNotification = (notif: NotificationItem) => {
      setNotifications((prev) => [notif, ...prev.slice(0, 49)]);
    };

    const onIncomingCall = (payload: IncomingCallPayload) => {
      setIncomingCall(payload);
    };

    sock.on(SOCKET_EVENTS.PRESENCE_UPDATE, onPresenceUpdate);
    sock.on(SOCKET_EVENTS.NOTIFICATION_NEW, onNotification);
    sock.on(SOCKET_EVENTS.CALL_INCOMING, onIncomingCall);

    return () => {
      sock.off(SOCKET_EVENTS.PRESENCE_UPDATE, onPresenceUpdate);
      sock.off(SOCKET_EVENTS.NOTIFICATION_NEW, onNotification);
      sock.off(SOCKET_EVENTS.CALL_INCOMING, onIncomingCall);
      sock.disconnect();
      setSocket(null);
    };
  }, [accessToken]);

  // Increment unread badges for background channels and DMs
  useEffect(() => {
    if (!socket) return;

    const onUnreadIncrement = (payload: { channelId: string; authorId: string | null }) => {
      if (payload.authorId === profile?.id) return;
      if (payload.channelId === activeChannelId) return;
      setUnreadMap((prev) => ({
        ...prev,
        [payload.channelId]: (prev[payload.channelId] ?? 0) + 1,
      }));
    };

    const onDmMessage = (msg: MessageItem) => {
      if (!msg.conversationId || msg.authorId === profile?.id) return;
      if (activeServerId === null && msg.conversationId === activeDmId) return;
      setConversations((prev) => {
        const exists = prev.some((c) => c.id === msg.conversationId);
        if (!exists) {
          void apiRequest<DirectConversationItem[]>('/api/v1/dms', { accessToken })
            .then(setConversations)
            .catch(() => {});
          return prev;
        }
        return prev.map((c) =>
          c.id === msg.conversationId
            ? { ...c, unreadCount: c.unreadCount + 1, lastMessageAt: msg.createdAt }
            : c,
        );
      });
    };

    socket.on(SOCKET_EVENTS.CHANNEL_UNREAD_INCREMENT, onUnreadIncrement);
    socket.on(SOCKET_EVENTS.MESSAGE_NEW, onDmMessage);
    return () => {
      socket.off(SOCKET_EVENTS.CHANNEL_UNREAD_INCREMENT, onUnreadIncrement);
      socket.off(SOCKET_EVENTS.MESSAGE_NEW, onDmMessage);
    };
  }, [socket, activeChannelId, activeDmId, activeServerId, profile?.id, accessToken]);

  const loadServerWorkspace = useCallback(async (serverId: string, token: string) => {
    setServerLoading(true);
    setError(null);
    try {
      const [detail, memberList, unreadList] = await Promise.all([
        apiRequest<ServerDetail>(`/api/v1/servers/${serverId}`, { accessToken: token }),
        apiRequest<ServerMemberItem[]>(`/api/v1/servers/${serverId}/members`, {
          accessToken: token,
        }),
        apiRequest<ChannelUnreadSummary[]>(`/api/v1/servers/${serverId}/unread`, {
          accessToken: token,
        }),
      ]);
      setActiveServer(detail);
      setMembers(memberList);
      setUnreadMap(
        Object.fromEntries(unreadList.map((u) => [u.channelId, u.unreadCount])),
      );
      setActiveChannelId((prev) => {
        if (prev && detail.channels.some((c) => c.id === prev)) return prev;
        return detail.defaultChannelId ?? detail.channels[0]?.id ?? null;
      });
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to load server.');
    } finally {
      setServerLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!activeServerId || !accessToken) {
      setActiveServer(null);
      setMembers([]);
      return;
    }
    void loadServerWorkspace(activeServerId, accessToken);
  }, [activeServerId, accessToken, loadServerWorkspace]);

  const handleChannelRead = useCallback((channelId: string) => {
    setUnreadMap((prev) => {
      if (!prev[channelId]) return prev;
      return { ...prev, [channelId]: 0 };
    });
  }, []);

  const handleDmRead = useCallback((conversationId: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0 } : c)),
    );
  }, []);

  const myPermissions = useMemo(() => {
    if (!activeServer) return BigInt(0);
    return BigInt(activeServer.myPermissions);
  }, [activeServer]);

  const canInvite = hasPermission(myPermissions, PERMISSIONS.CREATE_INVITES);
  const canManageServer = hasPermission(myPermissions, PERMISSIONS.MANAGE_SERVER);
  const canManageChannels = hasPermission(myPermissions, PERMISSIONS.MANAGE_CHANNELS);
  const canManageRoles = hasPermission(myPermissions, PERMISSIONS.MANAGE_ROLES);
  const canKick = hasPermission(myPermissions, PERMISSIONS.KICK_MEMBERS);
  const canBan = hasPermission(myPermissions, PERMISSIONS.BAN_MEMBERS);

  const activeChannel = useMemo(
    () => activeServer?.channels.find((c) => c.id === activeChannelId) ?? null,
    [activeServer, activeChannelId],
  );

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeDmId) ?? null,
    [conversations, activeDmId],
  );

  // Load active voice call participants preview when a voice channel is selected
  useEffect(() => {
    if (!activeChannel || activeChannel.type !== 'voice' || !accessToken) {
      setVoicePreview(null);
      return;
    }
    apiRequest<VoiceSessionSummary | null>(
      `/api/v1/calls/active?channelId=${activeChannel.id}`,
      { accessToken },
    )
      .then(setVoicePreview)
      .catch(() => setVoicePreview(null));
  }, [activeChannel, accessToken]);

  const groupedChannels = useMemo(() => {
    if (!activeServer) return { uncategorized: [], categories: [] };
    const uncategorized = activeServer.channels.filter((c) => !c.categoryId);
    const categories = activeServer.categories.map((cat) => ({
      category: cat,
      channels: activeServer.channels.filter((c) => c.categoryId === cat.id),
    }));
    return { uncategorized, categories };
  }, [activeServer]);

  const onlineMembers = useMemo(
    () => members.filter((m) => m.user.status !== 'offline'),
    [members],
  );
  const offlineMembers = useMemo(
    () => members.filter((m) => m.user.status === 'offline'),
    [members],
  );

  const unreadNotifCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications],
  );

  const totalDmUnread = useMemo(
    () => conversations.reduce((sum, c) => sum + c.unreadCount, 0),
    [conversations],
  );

  function getConversationLabel(conv: DirectConversationItem): string {
    if (conv.name) return conv.name;
    const others = conv.members.filter((m) => m.id !== profile?.id);
    if (others.length === 0) return 'Direct Message';
    return others.map((o) => o.displayName).join(', ');
  }

  function handleOpenDm(conv: DirectConversationItem) {
    setConversations((prev) => {
      if (prev.some((c) => c.id === conv.id)) return prev;
      return [conv, ...prev];
    });
    setActiveServerId(null);
    setActiveDmId(conv.id);
    setMobileNavOpen(false);
  }

  function handleStartDmCall(conv: DirectConversationItem, isVideo: boolean) {
    handleOpenDm(conv);
    setActiveCall({
      title: getConversationLabel(conv),
      target: { conversationId: conv.id },
      initialVideo: isVideo,
    });
  }

  function handleServerJoined(detail: ServerDetail) {
    setServers((prev) => {
      const exists = prev.some((s) => s.id === detail.id);
      if (exists) return prev.map((s) => (s.id === detail.id ? detail : s));
      return [...prev, detail];
    });
    setActiveServerId(detail.id);
    setActiveServer(detail);
    setActiveChannelId(detail.defaultChannelId ?? detail.channels[0]?.id ?? null);
    setMobileNavOpen(false);
  }

  function handleServerUpdated(detail: ServerDetail) {
    setActiveServer(detail);
    setServers((prev) => prev.map((s) => (s.id === detail.id ? detail : s)));
  }

  function handleServerRemoved(serverId: string) {
    setServers((prev) => {
      const remaining = prev.filter((s) => s.id !== serverId);
      setActiveServerId(remaining[0]?.id ?? null);
      return remaining;
    });
    setActiveServer(null);
    setMembers([]);
  }

  async function refreshActiveServer() {
    if (!activeServer || !accessToken) return;
    await loadServerWorkspace(activeServer.id, accessToken);
  }

  function handleMemberRolesSaved(userId: string, updatedRoles: RoleSummary[]) {
    setMembers((prev) =>
      prev.map((m) => (m.userId === userId ? { ...m, roles: updatedRoles } : m)),
    );
    setActionMessage('Updated member roles.');
  }

  async function handleLeaveServer() {
    if (!activeServer || !accessToken) return;
    setServerMenuOpen(false);
    try {
      await apiRequest(`/api/v1/servers/${activeServer.id}/leave`, {
        method: 'POST',
        accessToken,
      });
      handleServerRemoved(activeServer.id);
      setActionMessage(`Left ${activeServer.name}.`);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to leave server.');
    }
  }

  async function handleKickMember(member: ServerMemberItem) {
    if (!activeServer || !accessToken) return;
    setModeratingUserId(member.userId);
    setError(null);
    try {
      await apiRequest(`/api/v1/servers/${activeServer.id}/members/${member.userId}`, {
        method: 'DELETE',
        accessToken,
      });
      setMembers((prev) => prev.filter((m) => m.userId !== member.userId));
      setActionMessage(`Kicked ${member.user.displayName}.`);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to kick member.');
    } finally {
      setModeratingUserId(null);
    }
  }

  async function handleBanMember(member: ServerMemberItem) {
    if (!activeServer || !accessToken) return;
    setModeratingUserId(member.userId);
    setError(null);
    try {
      await apiRequest(`/api/v1/servers/${activeServer.id}/bans/${member.userId}`, {
        method: 'POST',
        accessToken,
        body: { reason: 'Banned by server moderator' },
      });
      setMembers((prev) => prev.filter((m) => m.userId !== member.userId));
      setActionMessage(`Banned ${member.user.displayName}.`);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to ban member.');
    } finally {
      setModeratingUserId(null);
    }
  }

  async function handleMarkNotifRead(id: string) {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    await apiRequest(`/api/v1/notifications/${id}/read`, {
      method: 'POST',
      accessToken,
    }).catch(() => {});
  }

  async function handleMarkAllNotifsRead() {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    await apiRequest('/api/v1/notifications/read-all', {
      method: 'POST',
      accessToken,
    }).catch(() => {});
  }

  async function handleSignOut() {
    const supabase = createSupabaseBrowserClient();
    socket?.disconnect();
    if (accessToken) {
      try {
        await apiRequest('/api/v1/auth/logout', { method: 'POST', accessToken });
      } catch {
        // Ignore API failure during signout
      }
    }
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  }

  const accentBg =
    themeAccent === 'violet'
      ? 'bg-gradient-to-br from-violet-500 to-purple-600'
      : themeAccent === 'sky'
        ? 'bg-gradient-to-br from-sky-500 to-blue-600'
        : 'bg-gradient-to-br from-orange-500 to-amber-600';

  if (bootLoading) {
    return (
      <div className="flex h-screen w-screen gap-2 bg-[#070606] p-2 text-zinc-100">
        <div className="hidden w-[72px] flex-col items-center gap-3 rounded-2xl border border-orange-500/20 bg-[#0b0908] py-3 sm:flex">
          <div className="size-12 animate-pulse rounded-2xl bg-zinc-800/80" />
          <div className="size-12 animate-pulse rounded-full bg-zinc-800/80" />
          <div className="size-12 animate-pulse rounded-full bg-zinc-800/80" />
        </div>
        <div className="hidden w-60 rounded-2xl border border-orange-500/20 bg-[#110d0b] p-4 md:block">
          <div className="h-6 w-32 animate-pulse rounded bg-zinc-800/80" />
          <div className="mt-6 space-y-2.5">
            <div className="h-8 animate-pulse rounded bg-zinc-800/60" />
            <div className="h-8 animate-pulse rounded bg-zinc-800/60" />
            <div className="h-8 animate-pulse rounded bg-zinc-800/60" />
          </div>
        </div>
        <div className="flex flex-1 items-center justify-center rounded-2xl border border-orange-500/20 bg-[#0e0b0a]">
          <div className="flex items-center gap-2 text-sm text-zinc-400">
            <Loader2 className="size-5 animate-spin text-orange-400" />
            Loading Aether workspace...
          </div>
        </div>
      </div>
    );
  }

  const sidebarContent = (
    <div className="flex h-full gap-2">
      {/* 1. Left Server Rail */}
      <nav
        aria-label="Servers"
        className="flex h-full w-[72px] shrink-0 flex-col items-center gap-2.5 overflow-y-auto rounded-2xl border border-orange-500/20 bg-[#0b0908]/95 py-3 shadow-xl"
      >
        <div className="relative flex w-full items-center justify-center">
          <button
            type="button"
            onClick={() => {
              setActiveServerId(null);
              setMobileNavOpen(false);
            }}
            title="Friends & Direct Messages"
            className={`group relative flex size-12 items-center justify-center transition-all ${
              activeServerId === null
                ? `rounded-2xl ${accentBg} text-white shadow-lg shadow-orange-500/30`
                : 'rounded-full border border-orange-500/20 bg-[#14100d] text-zinc-300 hover:rounded-2xl hover:border-orange-500/50 hover:bg-orange-500/20 hover:text-white'
            }`}
          >
            <Sparkles className="size-5" />
          </button>
          {totalDmUnread > 0 && (
            <span className="absolute bottom-0 right-2 rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
              {totalDmUnread > 9 ? '9+' : totalDmUnread}
            </span>
          )}
        </div>

        <div className="h-0.5 w-8 rounded-full bg-zinc-800" />

        {servers.map((srv) => {
          const isActive = srv.id === activeServerId;
          return (
            <div key={srv.id} className="relative flex w-full items-center justify-center">
              <span
                className={`absolute left-0 w-1 rounded-r-full bg-white transition-all ${
                  isActive ? 'h-9' : 'h-0'
                }`}
              />
              <button
                type="button"
                onClick={() => {
                  setActiveServerId(srv.id);
                  setMobileNavOpen(false);
                }}
                title={srv.name}
                className={`flex size-12 items-center justify-center overflow-hidden text-sm font-bold transition-all ${
                  isActive
                    ? `rounded-2xl ${accentBg} text-white ring-2 ring-indigo-400/50`
                    : 'rounded-[24px] bg-[#16181f] text-zinc-200 hover:rounded-2xl hover:bg-indigo-600 hover:text-white'
                }`}
              >
                {srv.iconUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={srv.iconUrl} alt={srv.name} className="size-full object-cover" />
                ) : (
                  srv.name.slice(0, 2).toUpperCase()
                )}
              </button>
            </div>
          );
        })}

        <button
          type="button"
          onClick={() => setAddServerModal({ open: true, tab: 'create' })}
          title="Create or Join Server"
          className="flex size-12 items-center justify-center rounded-[24px] bg-[#16181f] text-emerald-400 transition-all hover:rounded-2xl hover:bg-emerald-600 hover:text-white"
        >
          <Plus className="size-5" />
        </button>

        <button
          type="button"
          onClick={() => setAddServerModal({ open: true, tab: 'discover' })}
          title="Discover Public Servers"
          className="flex size-12 items-center justify-center rounded-[24px] bg-[#16181f] text-indigo-400 transition-all hover:rounded-2xl hover:bg-indigo-600 hover:text-white"
        >
          <Compass className="size-5" />
        </button>
      </nav>

      {/* 2. Channel / DM Sidebar */}
      <aside className="relative flex h-full w-60 shrink-0 flex-col overflow-hidden rounded-2xl border border-orange-500/20 bg-[#110d0b]/95 shadow-xl">
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-[radial-gradient(ellipse_at_bottom_left,rgba(249,115,22,0.16),transparent_70%)]" />
        {activeServer ? (
          <div className="relative border-b border-orange-500/15">
            <button
              type="button"
              onClick={() => setServerMenuOpen((prev) => !prev)}
              className="flex h-12 w-full items-center justify-between px-4 text-left text-sm font-semibold text-zinc-100 transition-colors hover:bg-zinc-800/60"
            >
              <span className="truncate">{activeServer.name}</span>
              <ChevronDown className="size-4 shrink-0 text-zinc-400" />
            </button>

            {serverMenuOpen && (
              <div className="absolute left-2 right-2 top-13 z-30 rounded-lg border border-zinc-800 bg-[#0b0c10] p-1.5 text-xs shadow-2xl">
                {canInvite && (
                  <button
                    type="button"
                    onClick={() => {
                      setServerMenuOpen(false);
                      setInviteModalOpen(true);
                    }}
                    className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-indigo-300 hover:bg-indigo-600 hover:text-white"
                  >
                    Invite People
                    <Link2 className="size-3.5" />
                  </button>
                )}
                {canManageChannels && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setServerMenuOpen(false);
                        setCreateChannelState({ open: true, categoryId: null });
                      }}
                      className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-zinc-200 hover:bg-zinc-800"
                    >
                      Create Channel
                      <Plus className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setServerMenuOpen(false);
                        setCategoryModalState({ open: true, category: null });
                      }}
                      className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-zinc-200 hover:bg-zinc-800"
                    >
                      Create Category
                      <FolderPlus className="size-3.5" />
                    </button>
                  </>
                )}
                {(canManageServer || canManageRoles || canBan) && (
                  <button
                    type="button"
                    onClick={() => {
                      setServerMenuOpen(false);
                      setServerSettingsOpen(true);
                    }}
                    className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-zinc-200 hover:bg-zinc-800"
                  >
                    Server Settings
                    <Settings className="size-3.5" />
                  </button>
                )}
                {!activeServer.isOwner && (
                  <button
                    type="button"
                    onClick={() => void handleLeaveServer()}
                    className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-rose-400 hover:bg-rose-500/15"
                  >
                    Leave Server
                    <LogOut className="size-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="flex h-12 items-center justify-between border-b border-zinc-800/80 px-4 text-sm font-semibold text-zinc-100">
            <span>Direct Messages</span>
            <button
              type="button"
              title="Create Group DM"
              onClick={() => setGroupDmModalOpen(true)}
              className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <Plus className="size-4" />
            </button>
          </div>
        )}

        <div className="flex-1 space-y-4 overflow-y-auto px-2 py-3">
          {!activeServer ? (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => {
                  setActiveDmId(null);
                  setMobileNavOpen(false);
                }}
                className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors ${
                  activeDmId === null
                    ? 'bg-indigo-500/20 text-zinc-50'
                    : 'text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-100'
                }`}
              >
                <Users className="size-4" />
                Friends & Search
              </button>

              <div className="space-y-1">
                <div className="flex items-center justify-between px-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                    Conversations
                  </span>
                </div>

                {conversations.length === 0 ? (
                  <p className="px-2 py-3 text-xs text-zinc-500">
                    No DMs yet. Add a friend to start chatting!
                  </p>
                ) : (
                  conversations.map((conv) => {
                    const label = getConversationLabel(conv);
                    const other =
                      conv.type === 'dm'
                        ? conv.members.find((m) => m.id !== profile?.id)
                        : null;
                    const isActive = conv.id === activeDmId;

                    return (
                      <button
                        key={conv.id}
                        type="button"
                        onClick={() => {
                          setActiveDmId(conv.id);
                          setMobileNavOpen(false);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                          isActive
                            ? 'bg-indigo-500/20 font-semibold text-zinc-50'
                            : 'text-zinc-300 hover:bg-zinc-800/60'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <UserAvatar
                            name={label}
                            avatarUrl={other?.avatarUrl}
                            status={other?.status ?? 'online'}
                            showStatus={conv.type === 'dm'}
                            size="sm"
                          />
                          <span className="truncate">{label}</span>
                        </div>
                        {conv.unreadCount > 0 && !isActive && (
                          <span className="rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            {conv.unreadCount}
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          ) : serverLoading ? (
            <div className="space-y-2 px-2">
              <div className="h-7 animate-pulse rounded bg-zinc-800/60" />
              <div className="h-7 animate-pulse rounded bg-zinc-800/60" />
              <div className="h-7 animate-pulse rounded bg-zinc-800/60" />
            </div>
          ) : (
            <>
              {groupedChannels.uncategorized.length > 0 && (
                <div className="space-y-0.5">
                  {groupedChannels.uncategorized.map((ch) => (
                    <ChannelRow
                      key={ch.id}
                      channel={ch}
                      active={ch.id === activeChannelId}
                      unreadCount={unreadMap[ch.id] ?? 0}
                      canManage={canManageChannels}
                      onSelect={() => {
                        setActiveChannelId(ch.id);
                        setMobileNavOpen(false);
                      }}
                      onEdit={() => setEditingChannel(ch)}
                    />
                  ))}
                </div>
              )}

              {groupedChannels.categories.map(({ category, channels: catChannels }) => (
                <div key={category.id} className="space-y-1">
                  <div className="group flex items-center justify-between px-2">
                    <span className="truncate text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                      {category.name}
                    </span>
                    {canManageChannels && (
                      <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                        <button
                          type="button"
                          title={`Rename ${category.name}`}
                          onClick={() => setCategoryModalState({ open: true, category })}
                          className="rounded p-0.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                        >
                          <Pencil className="size-3" />
                        </button>
                        <button
                          type="button"
                          title={`Add channel to ${category.name}`}
                          onClick={() =>
                            setCreateChannelState({ open: true, categoryId: category.id })
                          }
                          className="rounded p-0.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                        >
                          <Plus className="size-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="space-y-0.5">
                    {catChannels.map((ch) => (
                      <ChannelRow
                        key={ch.id}
                        channel={ch}
                        active={ch.id === activeChannelId}
                        unreadCount={unreadMap[ch.id] ?? 0}
                        canManage={canManageChannels}
                        onSelect={() => {
                          setActiveChannelId(ch.id);
                          setMobileNavOpen(false);
                        }}
                        onEdit={() => setEditingChannel(ch)}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </>
          )}
        </div>

        {/* Bottom User Bar */}
        <div className="flex items-center justify-between gap-2 border-t border-zinc-800/80 bg-[#111216] px-2.5 py-2">
          <button
            type="button"
            onClick={() => setUserSettingsOpen(true)}
            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md p-1 text-left transition-colors hover:bg-zinc-800/70"
          >
            <UserAvatar
              name={profile?.displayName ?? initialEmail}
              avatarUrl={profile?.avatarUrl}
              status={profile?.status ?? 'online'}
              size="sm"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-zinc-100">
                {profile?.displayName ?? 'Loading'}
              </p>
              <p className="truncate text-[11px] text-zinc-400">
                {profile?.customStatus || `@${profile?.username ?? 'user'}`}
              </p>
            </div>
          </button>

          <Button
            size="icon"
            variant="ghost"
            aria-label="User settings"
            onClick={() => setUserSettingsOpen(true)}
            className="size-8 shrink-0 text-zinc-400 hover:text-zinc-100"
          >
            <Settings className="size-4" />
          </Button>
        </div>
      </aside>
    </div>
  );

  return (
    <div className="flex h-screen w-screen gap-2 overflow-hidden bg-[#070606] p-2 text-zinc-100">
      {/* Desktop Left Sidebars */}
      <div className="hidden h-full md:flex">{sidebarContent}</div>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 flex p-2 md:hidden">
          <div className="h-full shadow-2xl">{sidebarContent}</div>
          <div className="flex-1 bg-black/70" onClick={() => setMobileNavOpen(false)} />
        </div>
      )}

      {/* 3. Main Workspace Area */}
      <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-orange-500/25 bg-[#0e0b0a]/95 shadow-2xl">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(249,115,22,0.14),transparent_42%),radial-gradient(circle_at_bottom_right,rgba(234,88,12,0.10),transparent_42%)]" />
        {/* Top Header */}
        <header className="relative z-10 flex h-12 shrink-0 items-center justify-between gap-3 border-b border-orange-500/15 px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <Button
              size="icon"
              variant="ghost"
              aria-label="Toggle navigation"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              className="size-8 md:hidden"
            >
              {mobileNavOpen ? <X className="size-4" /> : <Menu className="size-4" />}
            </Button>

            {activeServer && activeChannel ? (
              <div className="flex min-w-0 items-center gap-2">
                {activeChannel.type === 'voice' ? (
                  <Volume2 className="size-4 shrink-0 text-zinc-400" />
                ) : activeChannel.type === 'announcement' ? (
                  <Megaphone className="size-4 shrink-0 text-indigo-400" />
                ) : (
                  <Hash className="size-4 shrink-0 text-zinc-400" />
                )}
                <h1 className="truncate text-sm font-semibold text-zinc-50">
                  {activeChannel.name}
                </h1>
                {activeChannel.isPrivate && (
                  <Badge variant="secondary" className="py-0 text-[10px]">
                    <Lock className="size-2.5" />
                    Private
                  </Badge>
                )}
                {activeChannel.topic && (
                  <span className="hidden truncate border-l border-zinc-700 pl-2.5 text-xs text-zinc-400 sm:inline">
                    {activeChannel.topic}
                  </span>
                )}
              </div>
            ) : !activeServer && activeConversation ? (
              <div className="flex min-w-0 items-center gap-2">
                <MessageSquare className="size-4 text-indigo-400" />
                <h1 className="truncate text-sm font-semibold text-zinc-50">
                  {getConversationLabel(activeConversation)}
                </h1>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Sparkles className="size-4 text-indigo-400" />
                <h1 className="text-sm font-semibold text-zinc-50">
                  {activeServer ? activeServer.name : 'Friends & Direct Messages'}
                </h1>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {!activeServer && activeConversation && (
              <>
                <Button
                  size="icon"
                  variant="ghost"
                  title="Start Voice Call"
                  onClick={() => handleStartDmCall(activeConversation, false)}
                  className="size-8"
                >
                  <PhoneCall className="size-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  title="Start Video Call"
                  onClick={() => handleStartDmCall(activeConversation, true)}
                  className="size-8"
                >
                  <Video className="size-4" />
                </Button>
              </>
            )}

            {activeServer && activeChannel && activeChannel.type !== 'voice' && (
              <Button
                size="icon"
                variant="ghost"
                title="Pinned messages"
                onClick={() => setPinnedModalOpen(true)}
                className="size-8"
              >
                <Pin className="size-4" />
              </Button>
            )}
            {activeServer && (
              <Button
                size="icon"
                variant="ghost"
                title="Search messages"
                onClick={() => setSearchModalOpen(true)}
                className="size-8"
              >
                <Search className="size-4" />
              </Button>
            )}

            <button
              type="button"
              title="Notifications"
              onClick={() => setNotificationsOpen(true)}
              className="relative flex size-8 items-center justify-center rounded-md text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <Bell className="size-4" />
              {unreadNotifCount > 0 && (
                <span className="absolute right-1 top-1 size-2 rounded-full bg-rose-500" />
              )}
            </button>

            {activeServer && canManageChannels && activeChannel && (
              <Button
                size="icon"
                variant="ghost"
                title="Channel settings"
                onClick={() => setEditingChannel(activeChannel)}
                className="size-8"
              >
                <Settings className="size-4" />
              </Button>
            )}
            {activeServer && canInvite && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setInviteModalOpen(true)}
                className="hidden sm:inline-flex"
              >
                <Link2 className="size-3.5" />
                Invite
              </Button>
            )}
            {activeServer && (
              <Button
                size="icon"
                variant={showMemberList ? 'secondary' : 'ghost'}
                aria-label="Toggle member list"
                onClick={() => setShowMemberList((prev) => !prev)}
                className="size-8"
              >
                <Users className="size-4" />
              </Button>
            )}
          </div>
        </header>

        {/* Incoming Call Banner */}
        {incomingCall && !activeCall && (
          <div className="mx-4 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs">
            <div className="flex items-center gap-3">
              <UserAvatar
                name={incomingCall.caller.displayName}
                avatarUrl={incomingCall.caller.avatarUrl}
                status="online"
                size="sm"
              />
              <div>
                <p className="font-semibold text-emerald-200">
                  Incoming {incomingCall.isVideo ? 'Video' : 'Voice'} Call from{' '}
                  {incomingCall.caller.displayName}
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="destructive"
                onClick={() => setIncomingCall(null)}
              >
                Decline
              </Button>
              <Button
                size="sm"
                className="bg-emerald-600 hover:bg-emerald-500"
                onClick={() => {
                  setActiveCall({
                    title: `Call with ${incomingCall.caller.displayName}`,
                    target: incomingCall.conversationId
                      ? { conversationId: incomingCall.conversationId }
                      : { channelId: incomingCall.channelId ?? undefined },
                    initialVideo: incomingCall.isVideo,
                  });
                  setIncomingCall(null);
                }}
              >
                Accept
              </Button>
            </div>
          </div>
        )}

        {/* Global Error / Feedback Banner */}
        {error && (
          <div className="mx-4 mt-3 flex items-center justify-between gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-300">
            <span className="flex items-center gap-2">
              <AlertCircle className="size-4 shrink-0" />
              {error}
            </span>
            <button type="button" onClick={() => setError(null)} className="text-rose-200">
              <X className="size-3.5" />
            </button>
          </div>
        )}

        {actionMessage && (
          <div className="mx-4 mt-3 flex items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-300">
            <span>{actionMessage}</span>
            <button
              type="button"
              onClick={() => setActionMessage(null)}
              className="text-emerald-200"
            >
              <X className="size-3.5" />
            </button>
          </div>
        )}

        {/* Active LiveKit Call Stage */}
        {activeCall && accessToken ? (
          <CallRoom
            title={activeCall.title}
            target={activeCall.target}
            initialVideo={activeCall.initialVideo}
            accessToken={accessToken}
            onLeave={() => setActiveCall(null)}
          />
        ) : !activeServer ? (
          activeConversation && profile && accessToken ? (
            <ChannelChat
              target={{ kind: 'dm', conversation: activeConversation }}
              currentUserId={profile.id}
              accessToken={accessToken}
              socket={socket}
              pinnedModalOpen={false}
              onClosePinnedModal={() => {}}
              onTargetRead={handleDmRead}
            />
          ) : (
            <FriendsPanel
              accessToken={accessToken}
              onOpenDm={handleOpenDm}
              onStartCall={handleStartDmCall}
            />
          )
        ) : activeChannel && activeChannel.type !== 'voice' && profile && accessToken ? (
          <ChannelChat
            target={{ kind: 'channel', channel: activeChannel }}
            currentUserId={profile.id}
            accessToken={accessToken}
            socket={socket}
            pinnedModalOpen={pinnedModalOpen}
            onClosePinnedModal={() => setPinnedModalOpen(false)}
            onTargetRead={handleChannelRead}
            onBanned={(serverId, _code, message) => {
              setError(message);
              handleServerRemoved(serverId);
              router.push('/app');
            }}
          />
        ) : activeChannel && activeChannel.type === 'voice' ? (
          <div className="flex flex-1 items-center justify-center p-6">
            <div className="w-full max-w-md rounded-xl border border-zinc-800 bg-[#16181f] p-6 text-center space-y-4">
              <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-indigo-500/15 text-indigo-400">
                <Headphones className="size-7" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-zinc-50">{activeChannel.name}</h2>
                <p className="mt-1 text-xs text-zinc-400">
                  {activeChannel.topic || 'Join for live audio, video, and screen sharing.'}
                </p>
              </div>

              {voicePreview && voicePreview.participants.length > 0 && (
                <div className="rounded-lg border border-zinc-800 bg-[#111216] p-3 text-left">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                    Currently in channel ({voicePreview.participants.length})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {voicePreview.participants.map((p) => (
                      <span
                        key={p.id}
                        className="inline-flex items-center gap-1.5 rounded-full bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200"
                      >
                        <span className="size-2 rounded-full bg-emerald-400" />
                        {p.user.displayName}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-center gap-3 pt-1">
                <Button
                  onClick={() =>
                    setActiveCall({
                      title: activeChannel.name,
                      target: { channelId: activeChannel.id },
                      initialVideo: false,
                    })
                  }
                >
                  <PhoneCall className="size-4" />
                  Join Voice
                </Button>
                <Button
                  variant="secondary"
                  onClick={() =>
                    setActiveCall({
                      title: activeChannel.name,
                      target: { channelId: activeChannel.id },
                      initialVideo: true,
                    })
                  }
                >
                  <Video className="size-4" />
                  Join with Video
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-center p-6 text-xs text-zinc-400">
            Select a channel from the sidebar.
          </div>
        )}
      </main>

      {/* 4. Right Member List */}
      {activeServer && showMemberList && !activeCall && (
        <aside className="hidden w-60 shrink-0 flex-col rounded-2xl border border-orange-500/20 bg-[#110d0b]/95 shadow-xl lg:flex">
          <div className="flex h-12 items-center justify-between border-b border-orange-500/15 px-4">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Members — {members.length}
            </span>
          </div>

          <div className="flex-1 space-y-5 overflow-y-auto p-3">
            <MemberGroup
              title={`Online — ${onlineMembers.length}`}
              members={onlineMembers}
              currentUserId={profile?.id ?? ''}
              canManageRoles={canManageRoles}
              canKick={canKick}
              canBan={canBan}
              moderatingUserId={moderatingUserId}
              onEditRoles={setEditingMemberRoles}
              onKick={(m) => void handleKickMember(m)}
              onBan={(m) => void handleBanMember(m)}
            />

            {offlineMembers.length > 0 && (
              <MemberGroup
                title={`Offline — ${offlineMembers.length}`}
                members={offlineMembers}
                currentUserId={profile?.id ?? ''}
                canManageRoles={canManageRoles}
                canKick={canKick}
                canBan={canBan}
                moderatingUserId={moderatingUserId}
                onEditRoles={setEditingMemberRoles}
                onKick={(m) => void handleKickMember(m)}
                onBan={(m) => void handleBanMember(m)}
              />
            )}
          </div>
        </aside>
      )}

      {/* Modals */}
      {accessToken && (
        <>
          <CreateJoinServerModal
            open={addServerModal.open}
            initialTab={addServerModal.tab}
            accessToken={accessToken}
            onClose={() => setAddServerModal((prev) => ({ ...prev, open: false }))}
            onServerJoined={handleServerJoined}
          />

          <CreateGroupDmModal
            open={groupDmModalOpen}
            accessToken={accessToken}
            onClose={() => setGroupDmModalOpen(false)}
            onCreated={handleOpenDm}
          />

          <NotificationsModal
            open={notificationsOpen}
            notifications={notifications}
            onClose={() => setNotificationsOpen(false)}
            onMarkRead={(id) => void handleMarkNotifRead(id)}
            onMarkAllRead={() => void handleMarkAllNotifsRead()}
          />
        </>
      )}

      {accessToken && activeServer && (
        <>
          <InviteModal
            open={inviteModalOpen}
            serverId={activeServer.id}
            serverName={activeServer.name}
            accessToken={accessToken}
            onClose={() => setInviteModalOpen(false)}
          />

          <ServerSettingsModal
            open={serverSettingsOpen}
            server={activeServer}
            accessToken={accessToken}
            onClose={() => setServerSettingsOpen(false)}
            onUpdated={handleServerUpdated}
            onDeleted={handleServerRemoved}
          />

          <CreateChannelModal
            open={createChannelState.open}
            serverId={activeServer.id}
            categories={activeServer.categories}
            roles={activeServer.roles}
            initialCategoryId={createChannelState.categoryId}
            accessToken={accessToken}
            onClose={() => setCreateChannelState({ open: false, categoryId: null })}
            onCreated={(created) => {
              setActiveChannelId(created.id);
              void refreshActiveServer();
            }}
          />

          <CategoryModal
            open={categoryModalState.open}
            serverId={activeServer.id}
            category={categoryModalState.category}
            accessToken={accessToken}
            onClose={() => setCategoryModalState({ open: false, category: null })}
            onSaved={() => void refreshActiveServer()}
          />

          {editingChannel && (
            <ChannelSettingsModal
              open={Boolean(editingChannel)}
              channel={editingChannel}
              categories={activeServer.categories}
              roles={activeServer.roles}
              members={members}
              accessToken={accessToken}
              onClose={() => setEditingChannel(null)}
              onUpdated={() => void refreshActiveServer()}
              onDeleted={() => void refreshActiveServer()}
            />
          )}

          <MemberRolesModal
            open={Boolean(editingMemberRoles)}
            serverId={activeServer.id}
            member={editingMemberRoles}
            roles={activeServer.roles}
            accessToken={accessToken}
            onClose={() => setEditingMemberRoles(null)}
            onSaved={handleMemberRolesSaved}
          />

          <SearchMessagesModal
            open={searchModalOpen}
            serverId={activeServer.id}
            serverName={activeServer.name}
            channels={activeServer.channels}
            accessToken={accessToken}
            onClose={() => setSearchModalOpen(false)}
            onJumpToChannel={(chId) => setActiveChannelId(chId)}
          />
        </>
      )}

      {accessToken && profile && (
        <UserSettingsModal
          open={userSettingsOpen}
          profile={profile}
          accessToken={accessToken}
          themeAccent={themeAccent}
          onChangeTheme={setThemeAccent}
          onClose={() => setUserSettingsOpen(false)}
          onUpdated={setProfile}
          onSignOut={handleSignOut}
        />
      )}
    </div>
  );
}

function ChannelRow({
  channel,
  active,
  unreadCount,
  canManage,
  onSelect,
  onEdit,
}: {
  channel: ChannelPreview;
  active: boolean;
  unreadCount: number;
  canManage: boolean;
  onSelect: () => void;
  onEdit: () => void;
}) {
  return (
    <div
      className={`group flex items-center justify-between rounded-md pr-1 transition-colors ${
        active
          ? 'bg-indigo-500/20 font-medium text-zinc-50'
          : unreadCount > 0
            ? 'font-semibold text-zinc-100 hover:bg-zinc-800/60'
            : 'text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-200'
      }`}
    >
      <button
        type="button"
        onClick={onSelect}
        className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-1.5 text-left text-sm"
      >
        {channel.type === 'voice' ? (
          <Volume2 className="size-4 shrink-0 text-zinc-400" />
        ) : channel.type === 'announcement' ? (
          <Megaphone className="size-4 shrink-0 text-indigo-400" />
        ) : (
          <Hash className="size-4 shrink-0 text-zinc-400" />
        )}
        <span className="truncate">{channel.name}</span>
        {channel.isPrivate && <Lock className="size-3 shrink-0 text-zinc-400" />}
      </button>

      <div className="flex items-center gap-1">
        {unreadCount > 0 && !active && (
          <span className="rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
        {canManage && (
          <button
            type="button"
            title={`Edit ${channel.name}`}
            onClick={(e) => {
              e.stopPropagation();
              onEdit();
            }}
            className="rounded p-1 text-zinc-400 opacity-0 transition-opacity hover:text-zinc-100 group-hover:opacity-100"
          >
            <Settings className="size-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

function MemberGroup({
  title,
  members,
  currentUserId,
  canManageRoles,
  canKick,
  canBan,
  moderatingUserId,
  onEditRoles,
  onKick,
  onBan,
}: {
  title: string;
  members: ServerMemberItem[];
  currentUserId: string;
  canManageRoles: boolean;
  canKick: boolean;
  canBan: boolean;
  moderatingUserId: string | null;
  onEditRoles: (member: ServerMemberItem) => void;
  onKick: (member: ServerMemberItem) => void;
  onBan: (member: ServerMemberItem) => void;
}) {
  if (members.length === 0) return null;

  return (
    <div className="space-y-1.5">
      <p className="px-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
        {title}
      </p>
      {members.map((member) => {
        const display = member.nickname || member.user.displayName;
        const topRole = member.roles.find((r) => !r.isDefault);
        const canModerateTarget =
          member.userId !== currentUserId && !member.isOwner && (canKick || canBan);

        return (
          <div
            key={member.id}
            className="group flex items-center justify-between gap-2 rounded-md px-1.5 py-1.5 hover:bg-zinc-800/50"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <UserAvatar
                name={display}
                avatarUrl={member.user.avatarUrl}
                status={member.user.status}
                size="sm"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1">
                  <span
                    className="truncate text-xs font-medium"
                    style={{ color: topRole?.color ?? '#e4e4e7' }}
                  >
                    {display}
                  </span>
                  {member.isOwner && <Crown className="size-3 shrink-0 text-amber-400" />}
                  {!member.isOwner && topRole && (
                    <Shield
                      className="size-3 shrink-0"
                      style={{ color: topRole.color }}
                    />
                  )}
                </div>
                {member.user.customStatus && (
                  <p className="truncate text-[10px] text-zinc-500">{member.user.customStatus}</p>
                )}
              </div>
            </div>

            {(canManageRoles || canModerateTarget) && (
              <div className="hidden items-center gap-1 group-hover:flex">
                {canManageRoles && (
                  <button
                    type="button"
                    title={`Manage roles for ${display}`}
                    onClick={() => onEditRoles(member)}
                    className="rounded p-1 text-indigo-400 hover:bg-indigo-500/15"
                  >
                    <Shield className="size-3.5" />
                  </button>
                )}
                {canModerateTarget && canKick && (
                  <button
                    type="button"
                    title={`Kick ${display}`}
                    disabled={moderatingUserId === member.userId}
                    onClick={() => onKick(member)}
                    className="rounded p-1 text-amber-400 hover:bg-amber-500/15"
                  >
                    <UserMinus className="size-3.5" />
                  </button>
                )}
                {canModerateTarget && canBan && (
                  <button
                    type="button"
                    title={`Ban ${display}`}
                    disabled={moderatingUserId === member.userId}
                    onClick={() => onBan(member)}
                    className="rounded p-1 text-rose-400 hover:bg-rose-500/15"
                  >
                    <Ban className="size-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
