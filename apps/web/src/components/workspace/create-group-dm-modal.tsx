'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, Loader2, Users } from 'lucide-react';
import type { DirectConversationItem, FriendshipItem } from '@aether/shared';
import { apiRequest, ApiRequestError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Modal } from '@/components/ui/modal';
import { UserAvatar } from '@/components/ui/user-avatar';

interface CreateGroupDmModalProps {
  open: boolean;
  accessToken: string;
  onClose: () => void;
  onCreated: (conversation: DirectConversationItem) => void;
}

export function CreateGroupDmModal({
  open,
  accessToken,
  onClose,
  onCreated,
}: CreateGroupDmModalProps) {
  const [name, setName] = useState('');
  const [friends, setFriends] = useState<FriendshipItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName('');
    setSelectedIds([]);
    setError(null);
    setLoading(true);

    apiRequest<FriendshipItem[]>('/api/v1/friends', { accessToken })
      .then((list) => setFriends(list.filter((f) => f.status === 'accepted')))
      .catch(() => setFriends([]))
      .finally(() => setLoading(false));
  }, [open, accessToken]);

  function toggleMember(userId: string) {
    setSelectedIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId],
    );
  }

  async function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (selectedIds.length === 0) {
      setError('Select at least 1 friend to start a Group DM.');
      return;
    }

    setCreating(true);
    setError(null);
    try {
      const conv = await apiRequest<DirectConversationItem>('/api/v1/dms/group', {
        method: 'POST',
        accessToken,
        body: {
          ...(name.trim() ? { name: name.trim() } : {}),
          memberIds: selectedIds,
        },
      });
      onCreated(conv);
      onClose();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to create group DM.');
    } finally {
      setCreating(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create Group DM"
      description="Start a private group conversation or group call with friends."
      maxWidthClass="max-w-md"
    >
      <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="group-dm-name">Group Name (optional)</Label>
          <Input
            id="group-dm-name"
            placeholder="Weekend Gaming"
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={creating}
          />
        </div>

        <div className="space-y-2">
          <Label>Select Friends</Label>
          {loading ? (
            <div className="h-20 animate-pulse rounded-lg bg-zinc-800/60" />
          ) : friends.length === 0 ? (
            <p className="rounded-lg border border-zinc-800 bg-[#111216] p-4 text-center text-xs text-zinc-400">
              Add friends first to create a Group DM.
            </p>
          ) : (
            <div className="max-h-52 space-y-1.5 overflow-y-auto">
              {friends.map((f) => (
                <label
                  key={f.user.id}
                  className="flex cursor-pointer items-center justify-between rounded-lg border border-zinc-800 bg-[#111216] px-3 py-2 text-xs hover:border-zinc-700"
                >
                  <div className="flex items-center gap-2.5">
                    <UserAvatar
                      name={f.user.displayName}
                      avatarUrl={f.user.avatarUrl}
                      status={f.user.status}
                      size="sm"
                    />
                    <span>{f.user.displayName}</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(f.user.id)}
                    onChange={() => toggleMember(f.user.id)}
                    className="size-4 accent-indigo-600"
                  />
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose} disabled={creating}>
            Cancel
          </Button>
          <Button type="submit" disabled={creating || selectedIds.length === 0}>
            {creating ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Users className="size-4" />
            )}
            Create Group DM
          </Button>
        </div>
      </form>
    </Modal>
  );
}
