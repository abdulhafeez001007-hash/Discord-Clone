'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Ban,
  Check,
  CheckCircle2,
  Loader2,
  MessageSquare,
  PhoneCall,
  Search,
  UserCheck,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import type { DirectConversationItem, FriendshipItem, UserStatus } from '@aether/shared';
import { apiRequest, ApiRequestError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { UserAvatar } from '@/components/ui/user-avatar';

interface FriendsPanelProps {
  accessToken: string;
  onOpenDm: (conversation: DirectConversationItem) => void;
  onStartCall: (conversation: DirectConversationItem, isVideo: boolean) => void;
}

interface UserSearchResult {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  status: UserStatus;
  customStatus: string | null;
}

export function FriendsPanel({
  accessToken,
  onOpenDm,
  onStartCall,
}: FriendsPanelProps) {
  const [tab, setTab] = useState<'online' | 'all' | 'pending' | 'blocked' | 'add'>('online');
  const [friendships, setFriendships] = useState<FriendshipItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [addUsername, setAddUsername] = useState('');
  const [sendingReq, setSendingReq] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<UserSearchResult[]>([]);
  const [searching, setSearching] = useState(false);

  const loadFriendships = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<FriendshipItem[]>('/api/v1/friends', { accessToken });
      setFriendships(data);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to load friends.');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    void loadFriendships();
  }, [loadFriendships]);

  async function handleSendRequest(usernameValue: string) {
    if (!usernameValue.trim()) return;
    setSendingReq(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await apiRequest<FriendshipItem>('/api/v1/friends/request', {
        method: 'POST',
        accessToken,
        body: { username: usernameValue.trim() },
      });
      setAddUsername('');
      setSuccessMsg(`Friend request sent to @${usernameValue.replace(/^@/, '')}.`);
      await loadFriendships();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to send friend request.');
    } finally {
      setSendingReq(false);
    }
  }

  async function handleUserSearch(q: string) {
    setSearchQuery(q);
    if (q.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    setSearching(true);
    try {
      const list = await apiRequest<UserSearchResult[]>(
        `/api/v1/users/search?q=${encodeURIComponent(q.trim())}`,
        { accessToken },
      );
      setSearchResults(list);
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  }

  async function handleAccept(id: string) {
    setError(null);
    try {
      await apiRequest(`/api/v1/friends/${id}/accept`, {
        method: 'POST',
        accessToken,
      });
      await loadFriendships();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to accept request.');
    }
  }

  async function handleRemove(id: string) {
    setError(null);
    try {
      await apiRequest(`/api/v1/friends/${id}`, {
        method: 'DELETE',
        accessToken,
      });
      setFriendships((prev) => prev.filter((f) => f.id !== id));
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to remove friendship.');
    }
  }

  async function handleBlock(userId: string) {
    setError(null);
    try {
      await apiRequest(`/api/v1/friends/block/${userId}`, {
        method: 'POST',
        accessToken,
      });
      await loadFriendships();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to block user.');
    }
  }

  async function handleOpenDmOrCall(userId: string, startCall: boolean, isVideo = false) {
    setError(null);
    try {
      const conv = await apiRequest<DirectConversationItem>('/api/v1/dms', {
        method: 'POST',
        accessToken,
        body: { recipientId: userId },
      });
      if (startCall) {
        onStartCall(conv, isVideo);
      } else {
        onOpenDm(conv);
      }
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to open DM.');
    }
  }

  const accepted = friendships.filter((f) => f.status === 'accepted');
  const online = accepted.filter((f) => f.user.status !== 'offline');
  const pending = friendships.filter((f) => f.status === 'pending');
  const blocked = friendships.filter((f) => f.status === 'blocked');

  const displayedList =
    tab === 'online'
      ? online
      : tab === 'all'
        ? accepted
        : tab === 'pending'
          ? pending
          : blocked;

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-transparent">
      <div className="flex flex-wrap items-center gap-2 border-b border-orange-500/15 px-5 py-3">
        <div className="mr-2 flex items-center gap-2 text-sm font-semibold text-zinc-100">
          <Users className="size-4 text-orange-400" />
          Friends
        </div>
        {(
          [
            { id: 'online', label: `Online (${online.length})` },
            { id: 'all', label: `All (${accepted.length})` },
            { id: 'pending', label: `Pending (${pending.length})` },
            { id: 'blocked', label: `Blocked (${blocked.length})` },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              tab === item.id
                ? 'bg-zinc-800 text-zinc-50'
                : 'text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-200'
            }`}
          >
            {item.label}
          </button>
        ))}

        <Button
          size="sm"
          variant={tab === 'add' ? 'secondary' : 'default'}
          onClick={() => setTab('add')}
          className="ml-auto h-7 text-xs"
        >
          <UserPlus className="size-3.5" />
          Add Friend
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto p-5">
        {error && (
          <div className="mb-4 flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
            <AlertCircle className="size-4 shrink-0" />
            {error}
          </div>
        )}
        {successMsg && (
          <div className="mb-4 flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">
            <CheckCircle2 className="size-4 shrink-0" />
            {successMsg}
          </div>
        )}

        {tab === 'add' ? (
          <div className="mx-auto max-w-xl space-y-6">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendRequest(addUsername);
              }}
              className="rounded-xl border border-zinc-800 bg-[#16181f] p-5 space-y-3"
            >
              <h2 className="text-sm font-bold text-zinc-100">Add Friend by Username</h2>
              <p className="text-xs text-zinc-400">
                Enter their exact Aether username (e.g. <code className="text-indigo-300">aether_founder</code>).
              </p>
              <div className="flex gap-2">
                <Input
                  placeholder="Enter a username..."
                  value={addUsername}
                  onChange={(e) => setAddUsername(e.target.value)}
                  disabled={sendingReq}
                />
                <Button type="submit" disabled={sendingReq || !addUsername.trim()}>
                  {sendingReq ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    'Send Request'
                  )}
                </Button>
              </div>
            </form>

            <div className="rounded-xl border border-zinc-800 bg-[#16181f] p-5 space-y-3">
              <h2 className="text-sm font-bold text-zinc-100">Search Users</h2>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-3 size-4 text-zinc-500" />
                <Input
                  placeholder="Search by username or display name..."
                  value={searchQuery}
                  onChange={(e) => void handleUserSearch(e.target.value)}
                  className="pl-9"
                />
              </div>

              {searching ? (
                <div className="h-14 animate-pulse rounded-lg bg-zinc-800/60" />
              ) : searchResults.length > 0 ? (
                <div className="space-y-2 pt-1">
                  {searchResults.map((u) => (
                    <div
                      key={u.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-zinc-800 bg-[#111216] p-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <UserAvatar
                          name={u.displayName}
                          avatarUrl={u.avatarUrl}
                          status={u.status}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-zinc-100">
                            {u.displayName}
                          </p>
                          <p className="truncate text-xs text-zinc-400">@{u.username}</p>
                        </div>
                      </div>
                      <div className="flex gap-1.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => void handleOpenDmOrCall(u.id, false)}
                        >
                          <MessageSquare className="size-3.5" />
                          DM
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => void handleSendRequest(u.username)}
                        >
                          <UserPlus className="size-3.5" />
                          Add
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : searchQuery.trim().length >= 2 ? (
                <p className="text-xs text-zinc-500">No users found.</p>
              ) : null}
            </div>
          </div>
        ) : loading ? (
          <div className="space-y-2">
            <div className="h-14 animate-pulse rounded-lg bg-zinc-800/60" />
            <div className="h-14 animate-pulse rounded-lg bg-zinc-800/60" />
          </div>
        ) : displayedList.length === 0 ? (
          <div className="mx-auto mt-10 max-w-md rounded-xl border border-zinc-800 bg-[#16181f] p-8 text-center">
            <UserCheck className="mx-auto mb-3 size-8 text-zinc-500" />
            <p className="text-sm font-medium text-zinc-200">Nothing to show here yet</p>
            <p className="mt-1 text-xs text-zinc-400">
              {tab === 'online'
                ? 'None of your friends are currently online.'
                : tab === 'pending'
                  ? 'No pending friend requests.'
                  : tab === 'blocked'
                    ? 'You have not blocked anyone.'
                    : 'Add friends by username to start direct messages and calls.'}
            </p>
          </div>
        ) : (
          <div className="mx-auto max-w-3xl space-y-2">
            {displayedList.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800/80 bg-[#16181f] px-4 py-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <UserAvatar
                    name={item.user.displayName}
                    avatarUrl={item.user.avatarUrl}
                    status={item.user.status}
                    size="md"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-zinc-100">
                      {item.user.displayName}{' '}
                      <span className="text-xs font-normal text-zinc-400">
                        @{item.user.username}
                      </span>
                    </p>
                    <p className="truncate text-xs text-zinc-400">
                      {item.status === 'pending'
                        ? item.direction === 'incoming'
                          ? 'Incoming friend request'
                          : 'Outgoing friend request'
                        : item.status === 'blocked'
                          ? 'Blocked'
                          : item.user.customStatus || item.user.status}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {item.status === 'accepted' && (
                    <>
                      <Button
                        size="icon"
                        variant="secondary"
                        title="Message"
                        onClick={() => void handleOpenDmOrCall(item.user.id, false)}
                        className="size-8"
                      >
                        <MessageSquare className="size-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="secondary"
                        title="Voice Call"
                        onClick={() => void handleOpenDmOrCall(item.user.id, true, false)}
                        className="size-8"
                      >
                        <PhoneCall className="size-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="secondary"
                        title="Video Call"
                        onClick={() => void handleOpenDmOrCall(item.user.id, true, true)}
                        className="size-8"
                      >
                        <Video className="size-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        title="Block user"
                        onClick={() => void handleBlock(item.user.id)}
                        className="size-8 text-zinc-400 hover:text-rose-400"
                      >
                        <Ban className="size-4" />
                      </Button>
                    </>
                  )}

                  {item.status === 'pending' && item.direction === 'incoming' && (
                    <Button
                      size="icon"
                      variant="default"
                      title="Accept"
                      onClick={() => void handleAccept(item.id)}
                      className="size-8 bg-emerald-600 hover:bg-emerald-500"
                    >
                      <Check className="size-4" />
                    </Button>
                  )}

                  <Button
                    size="icon"
                    variant="ghost"
                    title={item.status === 'blocked' ? 'Unblock' : 'Remove'}
                    onClick={() => void handleRemove(item.id)}
                    className="size-8 text-zinc-400 hover:bg-rose-500/15 hover:text-rose-400"
                  >
                    <X className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
