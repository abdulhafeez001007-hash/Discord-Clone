'use client';

import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Hash,
  Loader2,
  Lock,
  Megaphone,
  Volume2,
} from 'lucide-react';
import {
  createChannelSchema,
  type ChannelCategoryPreview,
  type ChannelDetail,
  type ChannelType,
  type RoleSummary,
} from '@aether/shared';
import { apiRequest, ApiRequestError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Modal } from '@/components/ui/modal';

interface CreateChannelModalProps {
  open: boolean;
  serverId: string;
  categories: ChannelCategoryPreview[];
  roles: RoleSummary[];
  initialCategoryId?: string | null;
  accessToken: string;
  onClose: () => void;
  onCreated: (channel: ChannelDetail) => void;
}

export function CreateChannelModal({
  open,
  serverId,
  categories,
  roles,
  initialCategoryId = null,
  accessToken,
  onClose,
  onCreated,
}: CreateChannelModalProps) {
  const [type, setType] = useState<ChannelType>('text');
  const [name, setName] = useState('');
  const [topic, setTopic] = useState('');
  const [categoryId, setCategoryId] = useState<string>(initialCategoryId ?? '');
  const [isPrivate, setIsPrivate] = useState(false);
  const [slowmodeSeconds, setSlowmodeSeconds] = useState('0');
  const [allowedRoleIds, setAllowedRoleIds] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setType('text');
      setName('');
      setTopic('');
      setCategoryId(initialCategoryId ?? '');
      setIsPrivate(false);
      setSlowmodeSeconds('0');
      setAllowedRoleIds([]);
      setError(null);
    }
  }, [open, initialCategoryId]);

  const selectableRoles = roles.filter((r) => !r.isDefault);

  function toggleRole(roleId: string) {
    setAllowedRoleIds((prev) =>
      prev.includes(roleId) ? prev.filter((id) => id !== roleId) : [...prev, roleId],
    );
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const parsed = createChannelSchema.safeParse({
      name,
      type,
      categoryId: categoryId || null,
      topic: topic.trim() || null,
      isPrivate,
      slowmodeSeconds: Number(slowmodeSeconds) || 0,
      allowedRoleIds: isPrivate ? allowedRoleIds : [],
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Invalid channel settings.');
      return;
    }

    setCreating(true);
    try {
      const created = await apiRequest<ChannelDetail>(
        `/api/v1/servers/${serverId}/channels`,
        {
          method: 'POST',
          accessToken,
          body: parsed.data,
        },
      );
      onCreated(created);
      onClose();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to create channel.');
    } finally {
      setCreating(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create Channel"
      description="Add a text, announcement, or voice/video channel to your server."
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-1.5">
          <Label>Channel Type</Label>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { value: 'text', label: 'Text', Icon: Hash },
                { value: 'voice', label: 'Voice / Video', Icon: Volume2 },
                { value: 'announcement', label: 'Updates', Icon: Megaphone },
              ] as const
            ).map(({ value, label, Icon }) => (
              <button
                key={value}
                type="button"
                onClick={() => setType(value)}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2.5 text-xs font-medium transition-colors ${
                  type === value
                    ? 'border-indigo-500 bg-indigo-500/15 text-indigo-200'
                    : 'border-zinc-800 bg-[#111216] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Icon className="size-3.5" />
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="channel-name">Channel Name</Label>
          <Input
            id="channel-name"
            placeholder={type === 'voice' ? 'Team Standup' : 'new-channel'}
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={creating}
            required
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="channel-category">Category</Label>
            <select
              id="channel-category"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              disabled={creating}
              className="flex h-10 w-full rounded-md border border-zinc-700/80 bg-[#111216] px-3 text-sm text-zinc-100"
            >
              <option value="">No Category</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="channel-slowmode">Slowmode</Label>
            <select
              id="channel-slowmode"
              value={slowmodeSeconds}
              onChange={(e) => setSlowmodeSeconds(e.target.value)}
              disabled={creating || type === 'voice'}
              className="flex h-10 w-full rounded-md border border-zinc-700/80 bg-[#111216] px-3 text-sm text-zinc-100 disabled:opacity-50"
            >
              <option value="0">Off</option>
              <option value="5">5 seconds</option>
              <option value="10">10 seconds</option>
              <option value="30">30 seconds</option>
              <option value="60">1 minute</option>
              <option value="300">5 minutes</option>
            </select>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="channel-topic">Topic (optional)</Label>
          <Input
            id="channel-topic"
            placeholder="Let members know how to use this channel"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            disabled={creating}
            maxLength={300}
          />
        </div>

        <label className="flex items-center justify-between rounded-lg border border-zinc-800 bg-[#111216] px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2.5">
            <Lock className="size-4 text-indigo-400" />
            <div>
              <p className="font-medium text-zinc-200">Private Channel</p>
              <p className="text-zinc-400">
                Only selected roles, allowed members, and admins can view.
              </p>
            </div>
          </div>
          <input
            type="checkbox"
            checked={isPrivate}
            onChange={(e) => setIsPrivate(e.target.checked)}
            disabled={creating}
            className="size-4 accent-indigo-600"
          />
        </label>

        {isPrivate && selectableRoles.length > 0 && (
          <div className="space-y-2 rounded-lg border border-zinc-800 bg-[#111216] p-3">
            <p className="text-xs font-semibold text-zinc-300">Allowed Roles</p>
            <div className="max-h-32 space-y-1.5 overflow-y-auto">
              {selectableRoles.map((role) => (
                <label key={role.id} className="flex items-center gap-2 text-xs text-zinc-200">
                  <input
                    type="checkbox"
                    checked={allowedRoleIds.includes(role.id)}
                    onChange={() => toggleRole(role.id)}
                    className="size-3.5 accent-indigo-600"
                  />
                  <span
                    className="size-2.5 rounded-full"
                    style={{ backgroundColor: role.color }}
                  />
                  <span>{role.name}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose} disabled={creating}>
            Cancel
          </Button>
          <Button type="submit" disabled={creating}>
            {creating ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Creating...
              </>
            ) : (
              'Create Channel'
            )}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
