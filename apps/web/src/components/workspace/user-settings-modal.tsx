'use client';

import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ImagePlus,
  Loader2,
  LogOut,
  Save,
} from 'lucide-react';
import {
  updateProfileSchema,
  type UserProfile,
  type UserStatus,
} from '@aether/shared';
import { apiRequest, apiUpload, ApiRequestError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Modal } from '@/components/ui/modal';
import { UserAvatar } from '@/components/ui/user-avatar';

interface UserSettingsModalProps {
  open: boolean;
  profile: UserProfile;
  accessToken: string;
  themeAccent?: 'indigo' | 'violet' | 'sky';
  onChangeTheme?: (accent: 'indigo' | 'violet' | 'sky') => void;
  onClose: () => void;
  onUpdated: (profile: UserProfile) => void;
  onSignOut: () => Promise<void>;
}

const STATUS_OPTIONS: Array<{ value: UserStatus; label: string }> = [
  { value: 'online', label: 'Online' },
  { value: 'idle', label: 'Idle' },
  { value: 'dnd', label: 'Do Not Disturb' },
  { value: 'offline', label: 'Invisible / Offline' },
];

export function UserSettingsModal({
  open,
  profile,
  accessToken,
  themeAccent = 'indigo',
  onChangeTheme,
  onClose,
  onUpdated,
  onSignOut,
}: UserSettingsModalProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [username, setUsername] = useState(profile.username);
  const [customStatus, setCustomStatus] = useState(profile.customStatus ?? '');
  const [bio, setBio] = useState(profile.bio ?? '');
  const [status, setStatus] = useState<UserStatus>(profile.status);
  const [bannerColor, setBannerColor] = useState(profile.bannerColor);

  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDisplayName(profile.displayName);
      setUsername(profile.username);
      setCustomStatus(profile.customStatus ?? '');
      setBio(profile.bio ?? '');
      setStatus(profile.status);
      setBannerColor(profile.bannerColor);
      setError(null);
      setMessage(null);
    }
  }, [open, profile]);

  async function handleAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    setError(null);
    setMessage(null);
    try {
      const fd = new FormData();
      fd.append('avatar', file);
      const updated = await apiUpload<UserProfile>('/api/v1/auth/avatar', fd, accessToken);
      onUpdated(updated);
      setMessage('Avatar uploaded.');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Avatar upload failed.');
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setMessage(null);

    const parsed = updateProfileSchema.safeParse({
      displayName: displayName.trim(),
      username: username.toLowerCase().trim(),
      customStatus: customStatus.trim() || null,
      bio: bio.trim() || null,
      status,
      bannerColor,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Invalid profile data.');
      return;
    }

    setSaving(true);
    try {
      const updated = await apiRequest<UserProfile>('/api/v1/auth/me', {
        method: 'PATCH',
        accessToken,
        body: parsed.data,
      });
      onUpdated(updated);
      setMessage('Profile saved.');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSignOutClick() {
    setSigningOut(true);
    try {
      await onSignOut();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="User Settings"
      description="Customize your profile, avatar, and online presence."
    >
      <div className="space-y-5">
        <div className="overflow-hidden rounded-xl border border-zinc-800 bg-[#111216]">
          <div className="h-16 w-full" style={{ backgroundColor: bannerColor }} />
          <div className="-mt-8 flex items-end justify-between gap-3 px-4 pb-4">
            <div className="flex items-end gap-3">
              <UserAvatar
                name={displayName || profile.displayName}
                avatarUrl={profile.avatarUrl}
                status={status}
                size="lg"
                className="rounded-full border-4 border-[#111216]"
              />
              <div>
                <p className="text-sm font-bold text-zinc-50">{profile.displayName}</p>
                <p className="text-xs text-zinc-400">@{profile.username}</p>
              </div>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700">
              {uploadingAvatar ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <ImagePlus className="size-3.5" />
              )}
              {uploadingAvatar ? 'Uploading...' : 'Change Avatar'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={(e) => void handleAvatarUpload(e)}
                className="hidden"
                disabled={uploadingAvatar}
              />
            </label>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {message && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">
            <CheckCircle2 className="size-4 shrink-0" />
            <span>{message}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="settings-displayName">Display Name</Label>
              <Input
                id="settings-displayName"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                disabled={saving}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="settings-username">Username</Label>
              <Input
                id="settings-username"
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase())}
                disabled={saving}
                required
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="settings-status">Status</Label>
              <select
                id="settings-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as UserStatus)}
                disabled={saving}
                className="flex h-10 w-full rounded-md border border-zinc-700/80 bg-[#111216] px-3 text-sm text-zinc-100"
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="settings-banner">Banner Color</Label>
              <div className="flex gap-2">
                <Input
                  id="settings-banner"
                  type="color"
                  value={bannerColor}
                  onChange={(e) => setBannerColor(e.target.value)}
                  disabled={saving}
                  className="h-10 w-14 cursor-pointer p-1"
                />
                <Input
                  value={bannerColor}
                  onChange={(e) => setBannerColor(e.target.value)}
                  disabled={saving}
                />
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="settings-custom-status">Custom Status</Label>
            <Input
              id="settings-custom-status"
              placeholder="What's happening?"
              value={customStatus}
              onChange={(e) => setCustomStatus(e.target.value)}
              disabled={saving}
              maxLength={80}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="settings-bio">Bio</Label>
            <textarea
              id="settings-bio"
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              disabled={saving}
              maxLength={300}
              className="w-full rounded-md border border-zinc-700/80 bg-[#111216] px-3 py-2 text-sm text-zinc-100 focus-visible:border-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/30"
            />
          </div>

          {onChangeTheme && (
            <div className="space-y-1.5">
              <Label>Theme Accent Preference</Label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'indigo', label: 'Charcoal Indigo', dot: 'bg-indigo-500' },
                    { id: 'violet', label: 'Midnight Violet', dot: 'bg-violet-500' },
                    { id: 'sky', label: 'Obsidian Sky', dot: 'bg-sky-500' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onChangeTheme(item.id)}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs transition-colors ${
                      themeAccent === item.id
                        ? 'border-indigo-500 bg-indigo-500/15 text-zinc-100'
                        : 'border-zinc-800 bg-[#111216] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <span className={`size-3 rounded-full ${item.dot}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => void handleSignOutClick()}
              disabled={signingOut}
            >
              {signingOut ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <LogOut className="size-4" />
              )}
              Sign Out
            </Button>

            <Button type="submit" disabled={saving}>
              {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              Save Changes
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
