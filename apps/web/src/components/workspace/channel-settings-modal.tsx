'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Loader2,
  Lock,
  Save,
  Shield,
  Slash,
  Trash2,
  X,
} from 'lucide-react';
import {
  PERMISSION_CATALOG,
  PERMISSIONS,
  updateChannelSchema,
  type ChannelCategoryPreview,
  type ChannelDetail,
  type ChannelPermissionOverrideItem,
  type ChannelPreview,
  type RoleSummary,
  type ServerMemberItem,
} from '@aether/shared';
import { apiRequest, ApiRequestError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Modal } from '@/components/ui/modal';

interface ChannelSettingsModalProps {
  open: boolean;
  channel: ChannelPreview;
  categories: ChannelCategoryPreview[];
  roles: RoleSummary[];
  members: ServerMemberItem[];
  accessToken: string;
  onClose: () => void;
  onUpdated: () => void;
  onDeleted: (channelId: string) => void;
}

const CHANNEL_OVERRIDE_PERMS = PERMISSION_CATALOG.filter(
  (p) =>
    p.key === 'VIEW_CHANNEL' ||
    p.key === 'SEND_MESSAGES' ||
    p.key === 'ATTACH_FILES' ||
    p.key === 'ADD_REACTIONS' ||
    p.key === 'MANAGE_MESSAGES' ||
    p.key === 'CONNECT_VOICE' ||
    p.key === 'SPEAK_VOICE' ||
    p.key === 'VIDEO_VOICE' ||
    p.key === 'SCREEN_SHARE' ||
    p.key === 'MUTE_MEMBERS',
);

export function ChannelSettingsModal({
  open,
  channel,
  categories,
  roles,
  members,
  accessToken,
  onClose,
  onUpdated,
  onDeleted,
}: ChannelSettingsModalProps) {
  const [tab, setTab] = useState<'overview' | 'permissions'>('overview');
  const [name, setName] = useState(channel.name);
  const [topic, setTopic] = useState(channel.topic ?? '');
  const [categoryId, setCategoryId] = useState(channel.categoryId ?? '');
  const [isPrivate, setIsPrivate] = useState(channel.isPrivate);
  const [slowmodeSeconds, setSlowmodeSeconds] = useState(String(channel.slowmodeSeconds));

  const [overrides, setOverrides] = useState<ChannelPermissionOverrideItem[]>([]);
  const [selectedTarget, setSelectedTarget] = useState<string>('');
  const [allowMask, setAllowMask] = useState<bigint>(BigInt(0));
  const [denyMask, setDenyMask] = useState<bigint>(BigInt(0));

  const [loadingDetail, setLoadingDetail] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    if (!open) return;
    setLoadingDetail(true);
    try {
      const detail = await apiRequest<ChannelDetail>(`/api/v1/channels/${channel.id}`, {
        accessToken,
      });
      setOverrides(detail.overrides);
      const defaultTarget = roles[0] ? `role:${roles[0].id}` : '';
      setSelectedTarget((prev) => prev || defaultTarget);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to load channel settings.');
    } finally {
      setLoadingDetail(false);
    }
  }, [open, channel.id, accessToken, roles]);

  useEffect(() => {
    if (open) {
      setTab('overview');
      setName(channel.name);
      setTopic(channel.topic ?? '');
      setCategoryId(channel.categoryId ?? '');
      setIsPrivate(channel.isPrivate);
      setSlowmodeSeconds(String(channel.slowmodeSeconds));
      setError(null);
      setMessage(null);
      void loadDetail();
    }
  }, [open, channel, loadDetail]);

  useEffect(() => {
    if (!selectedTarget) return;
    const [targetType, targetId] = selectedTarget.split(':');
    const existing = overrides.find(
      (o) => o.targetType === targetType && o.targetId === targetId,
    );
    setAllowMask(existing ? BigInt(existing.allow) : BigInt(0));
    setDenyMask(existing ? BigInt(existing.deny) : BigInt(0));
  }, [selectedTarget, overrides]);

  async function handleSaveOverview(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setMessage(null);

    const parsed = updateChannelSchema.safeParse({
      name,
      topic: topic.trim() || null,
      categoryId: categoryId || null,
      isPrivate,
      slowmodeSeconds: Number(slowmodeSeconds) || 0,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Invalid channel data.');
      return;
    }

    setSaving(true);
    try {
      await apiRequest<ChannelDetail>(`/api/v1/channels/${channel.id}`, {
        method: 'PATCH',
        accessToken,
        body: parsed.data,
      });
      await loadDetail();
      onUpdated();
      setMessage('Channel updated.');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to update channel.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteChannel() {
    setDeleting(true);
    setError(null);
    try {
      await apiRequest(`/api/v1/channels/${channel.id}`, {
        method: 'DELETE',
        accessToken,
      });
      onDeleted(channel.id);
      onClose();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to delete channel.');
    } finally {
      setDeleting(false);
    }
  }

  function setPermState(flag: bigint, state: 'allow' | 'inherit' | 'deny') {
    if (state === 'allow') {
      setAllowMask((prev) => prev | flag);
      setDenyMask((prev) => prev & ~flag);
    } else if (state === 'deny') {
      setDenyMask((prev) => prev | flag);
      setAllowMask((prev) => prev & ~flag);
    } else {
      setAllowMask((prev) => prev & ~flag);
      setDenyMask((prev) => prev & ~flag);
    }
  }

  async function handleSaveOverride() {
    if (!selectedTarget) return;
    const [targetType, targetId] = selectedTarget.split(':') as ['role' | 'member', string];
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const saved = await apiRequest<ChannelPermissionOverrideItem>(
        `/api/v1/channels/${channel.id}/overrides`,
        {
          method: 'PUT',
          accessToken,
          body: {
            targetType,
            targetId,
            allow: allowMask.toString(),
            deny: denyMask.toString(),
          },
        },
      );
      setOverrides((prev) => {
        const filtered = prev.filter(
          (o) => !(o.targetType === saved.targetType && o.targetId === saved.targetId),
        );
        return [...filtered, saved];
      });
      onUpdated();
      setMessage('Permission override saved.');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to save override.');
    } finally {
      setSaving(false);
    }
  }

  async function handleResetOverride() {
    if (!selectedTarget) return;
    const [targetType, targetId] = selectedTarget.split(':');
    const existing = overrides.find(
      (o) => o.targetType === targetType && o.targetId === targetId,
    );
    if (!existing) {
      setAllowMask(BigInt(0));
      setDenyMask(BigInt(0));
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await apiRequest(`/api/v1/channels/${channel.id}/overrides/${existing.id}`, {
        method: 'DELETE',
        accessToken,
      });
      setOverrides((prev) => prev.filter((o) => o.id !== existing.id));
      setAllowMask(BigInt(0));
      setDenyMask(BigInt(0));
      onUpdated();
      setMessage('Override removed.');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to reset override.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`#${channel.name} — Channel Settings`}
      description="Configure channel details, privacy, and role/member permission overrides."
      maxWidthClass="max-w-2xl"
    >
      <div className="mb-5 flex gap-2 border-b border-zinc-800 pb-3">
        <Button
          size="sm"
          variant={tab === 'overview' ? 'default' : 'ghost'}
          onClick={() => setTab('overview')}
        >
          Overview
        </Button>
        <Button
          size="sm"
          variant={tab === 'permissions' ? 'default' : 'ghost'}
          onClick={() => setTab('permissions')}
        >
          <Shield className="size-3.5" />
          Permissions
        </Button>
      </div>

      {error && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {message && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">
          <CheckCircle2 className="size-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {tab === 'overview' && (
        <form onSubmit={(e) => void handleSaveOverview(e)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="edit-ch-name">Channel Name</Label>
            <Input
              id="edit-ch-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={saving || deleting}
              required
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="edit-ch-cat">Category</Label>
              <select
                id="edit-ch-cat"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                disabled={saving || deleting}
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
              <Label htmlFor="edit-ch-slowmode">Slowmode</Label>
              <select
                id="edit-ch-slowmode"
                value={slowmodeSeconds}
                onChange={(e) => setSlowmodeSeconds(e.target.value)}
                disabled={saving || deleting || channel.type === 'voice'}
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
            <Label htmlFor="edit-ch-topic">Topic</Label>
            <Input
              id="edit-ch-topic"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              disabled={saving || deleting}
              maxLength={300}
            />
          </div>

          <label className="flex items-center justify-between rounded-lg border border-zinc-800 bg-[#111216] px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2.5">
              <Lock className="size-4 text-indigo-400" />
              <div>
                <p className="font-medium text-zinc-200">Private Channel</p>
                <p className="text-zinc-400">
                  Restrict access using role or member permission overrides.
                </p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={isPrivate}
              onChange={(e) => setIsPrivate(e.target.checked)}
              disabled={saving || deleting}
              className="size-4 accent-indigo-600"
            />
          </label>

          <div className="flex items-center justify-between pt-2">
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => void handleDeleteChannel()}
              disabled={saving || deleting}
            >
              {deleting ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Trash2 className="size-4" />
              )}
              Delete Channel
            </Button>

            <Button type="submit" disabled={saving || deleting}>
              {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              Save Changes
            </Button>
          </div>
        </form>
      )}

      {tab === 'permissions' && (
        <div className="space-y-4">
          {loadingDetail ? (
            <div className="h-32 animate-pulse rounded-lg bg-zinc-800/60" />
          ) : (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="override-target">Target Role or Member</Label>
                <select
                  id="override-target"
                  value={selectedTarget}
                  onChange={(e) => setSelectedTarget(e.target.value)}
                  className="flex h-10 w-full rounded-md border border-zinc-700/80 bg-[#111216] px-3 text-sm text-zinc-100"
                >
                  <optgroup label="Roles">
                    {roles.map((r) => (
                      <option key={r.id} value={`role:${r.id}`}>
                        Role: {r.name}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Members">
                    {members
                      .filter((m) => !m.isOwner)
                      .map((m) => (
                        <option key={m.userId} value={`member:${m.userId}`}>
                          Member: {m.nickname || m.user.displayName} (@{m.user.username})
                        </option>
                      ))}
                  </optgroup>
                </select>
              </div>

              <div className="space-y-2 rounded-xl border border-zinc-800 bg-[#111216] p-3">
                {CHANNEL_OVERRIDE_PERMS.map((perm) => {
                  const flag = PERMISSIONS[perm.key];
                  const isAllow = (allowMask & flag) === flag;
                  const isDeny = (denyMask & flag) === flag;
                  const state = isAllow ? 'allow' : isDeny ? 'deny' : 'inherit';

                  return (
                    <div
                      key={perm.key}
                      className="flex items-center justify-between gap-3 border-b border-zinc-800/60 pb-2 last:border-b-0 last:pb-0"
                    >
                      <div>
                        <p className="text-xs font-medium text-zinc-100">{perm.label}</p>
                        <p className="text-[11px] text-zinc-500">{perm.description}</p>
                      </div>
                      <div className="flex shrink-0 overflow-hidden rounded-md border border-zinc-700">
                        <button
                          type="button"
                          title="Deny"
                          onClick={() => setPermState(flag, 'deny')}
                          className={`p-1.5 transition-colors ${
                            state === 'deny'
                              ? 'bg-rose-600 text-white'
                              : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          <X className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Inherit"
                          onClick={() => setPermState(flag, 'inherit')}
                          className={`border-x border-zinc-700 p-1.5 transition-colors ${
                            state === 'inherit'
                              ? 'bg-zinc-700 text-white'
                              : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          <Slash className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Allow"
                          onClick={() => setPermState(flag, 'allow')}
                          className={`p-1.5 transition-colors ${
                            state === 'allow'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          <Check className="size-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between pt-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void handleResetOverride()}
                  disabled={saving}
                >
                  Reset Override
                </Button>
                <Button
                  type="button"
                  onClick={() => void handleSaveOverride()}
                  disabled={saving}
                >
                  {saving ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Save className="size-4" />
                  )}
                  Save Override
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
