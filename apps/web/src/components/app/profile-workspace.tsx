'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  LogOut,
  Save,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  updateProfileSchema,
  type UserProfile,
  type UserStatus,
} from '@aether/shared';
import { apiRequest, ApiRequestError } from '@/lib/api';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const STATUS_OPTIONS: Array<{ value: UserStatus; label: string; dotClass: string }> = [
  { value: 'online', label: 'Online', dotClass: 'bg-emerald-400' },
  { value: 'idle', label: 'Idle', dotClass: 'bg-amber-400' },
  { value: 'dnd', label: 'Do Not Disturb', dotClass: 'bg-rose-500' },
  { value: 'offline', label: 'Invisible / Offline', dotClass: 'bg-zinc-500' },
];

interface ProfileWorkspaceProps {
  initialEmail: string;
  initialEmailConfirmed: boolean;
}

export function ProfileWorkspace({
  initialEmail,
  initialEmailConfirmed,
}: ProfileWorkspaceProps) {
  const router = useRouter();

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [emailConfirmed, setEmailConfirmed] = useState(initialEmailConfirmed);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [customStatus, setCustomStatus] = useState('');
  const [bio, setBio] = useState('');
  const [status, setStatus] = useState<UserStatus>('online');
  const [bannerColor, setBannerColor] = useState('#6366f1');

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const fetchProfile = useCallback(async () => {
    setLoadingProfile(true);
    setLoadError(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        router.push('/login');
        return;
      }

      const result = await apiRequest<{ user: UserProfile; emailConfirmed: boolean }>(
        '/api/v1/auth/me',
        { accessToken: data.session.access_token },
      );

      setProfile(result.user);
      setEmailConfirmed(result.emailConfirmed);
      setDisplayName(result.user.displayName);
      setUsername(result.user.username);
      setCustomStatus(result.user.customStatus ?? '');
      setBio(result.user.bio ?? '');
      setStatus(result.user.status);
      setBannerColor(result.user.bannerColor);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setLoadError(err.message);
      } else {
        setLoadError('Could not load profile from backend API.');
      }
    } finally {
      setLoadingProfile(false);
    }
  }, [router]);

  useEffect(() => {
    void fetchProfile();
  }, [fetchProfile]);

  async function handleSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaveError(null);
    setSaveMessage(null);

    const parsed = updateProfileSchema.safeParse({
      displayName: displayName.trim(),
      username: username.toLowerCase().trim(),
      customStatus: customStatus.trim() || null,
      bio: bio.trim() || null,
      status,
      bannerColor,
    });

    if (!parsed.success) {
      setSaveError(parsed.error.issues[0]?.message ?? 'Invalid profile values.');
      return;
    }

    setSaving(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        router.push('/login');
        return;
      }

      const updated = await apiRequest<UserProfile>('/api/v1/auth/me', {
        method: 'PATCH',
        accessToken: data.session.access_token,
        body: parsed.data,
      });

      setProfile(updated);
      setSaveMessage('Profile updated.');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSignOut() {
    setSigningOut(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data } = await supabase.auth.getSession();
      if (data.session) {
        try {
          await apiRequest('/api/v1/auth/logout', {
            method: 'POST',
            accessToken: data.session.access_token,
          });
        } catch {
          // Proceed with Supabase client signout regardless
        }
      }
      await supabase.auth.signOut();
      router.push('/login');
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  const currentStatusMeta =
    STATUS_OPTIONS.find((item) => item.value === status) ?? STATUS_OPTIONS[0]!;
  const initials = (displayName || profile?.displayName || initialEmail || 'A')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="min-h-screen bg-[#111216] px-4 py-8 text-zinc-100">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-zinc-800 bg-[#16181f] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400">
              <Sparkles className="size-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-zinc-50">Aether Account Workspace</h1>
              <p className="text-xs text-zinc-400">
                Phase 2 authenticated session & profile management (servers & channels arrive in
                Phase 3)
              </p>
            </div>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleSignOut()}
            disabled={signingOut}
          >
            {signingOut ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <LogOut className="size-4" />
            )}
            Sign Out
          </Button>
        </header>

        {loadingProfile ? (
          <Card>
            <CardContent className="space-y-4 p-6">
              <div className="h-24 animate-pulse rounded-lg bg-zinc-800/60" />
              <div className="h-10 animate-pulse rounded-md bg-zinc-800/60" />
              <div className="h-10 animate-pulse rounded-md bg-zinc-800/60" />
            </CardContent>
          </Card>
        ) : loadError ? (
          <Card>
            <CardHeader>
              <CardTitle>Profile Sync Pending</CardTitle>
              <CardDescription>
                Signed in as {initialEmail}, but the backend API could not reach the profile table
                yet.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300">
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <span>{loadError}</span>
              </div>
              <Button variant="secondary" onClick={() => void fetchProfile()}>
                Retry Profile Load
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <div className="h-24 w-full" style={{ backgroundColor: bannerColor }} />
            <CardHeader className="-mt-10 flex flex-row flex-wrap items-end justify-between gap-4">
              <div className="flex items-end gap-4">
                <div className="relative flex size-20 items-center justify-center rounded-full border-4 border-[#16181f] bg-indigo-600 text-xl font-bold text-white shadow-lg">
                  {initials}
                  <span
                    className={`absolute bottom-0.5 right-0.5 size-4 rounded-full border-2 border-[#16181f] ${currentStatusMeta.dotClass}`}
                  />
                </div>
                <div className="pb-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle>{profile?.displayName ?? displayName}</CardTitle>
                    <Badge variant={emailConfirmed ? 'success' : 'warning'}>
                      <ShieldCheck className="size-3" />
                      {emailConfirmed ? 'Email Verified' : 'Verification Pending'}
                    </Badge>
                  </div>
                  <p className="text-xs text-zinc-400">
                    @{profile?.username ?? username} · {profile?.email ?? initialEmail}
                  </p>
                </div>
              </div>
            </CardHeader>

            <CardContent>
              <form onSubmit={(e) => void handleSave(e)} className="space-y-4 pt-2">
                {saveError && (
                  <div className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
                    <AlertCircle className="mt-0.5 size-4 shrink-0" />
                    <span>{saveError}</span>
                  </div>
                )}

                {saveMessage && (
                  <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">
                    <CheckCircle2 className="size-4 shrink-0" />
                    <span>{saveMessage}</span>
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="displayName">Display Name</Label>
                    <Input
                      id="displayName"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      disabled={saving}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="username">Username</Label>
                    <Input
                      id="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value.toLowerCase())}
                      disabled={saving}
                      required
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="status">Presence Status</Label>
                    <select
                      id="status"
                      value={status}
                      onChange={(e) => setStatus(e.target.value as UserStatus)}
                      disabled={saving}
                      className="flex h-10 w-full rounded-md border border-zinc-700/80 bg-[#111216] px-3 py-2 text-sm text-zinc-100 focus-visible:border-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/30"
                    >
                      {STATUS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="bannerColor">Profile Banner Color</Label>
                    <div className="flex items-center gap-2">
                      <Input
                        id="bannerColor"
                        type="color"
                        value={bannerColor}
                        onChange={(e) => setBannerColor(e.target.value)}
                        disabled={saving}
                        className="h-10 w-16 cursor-pointer p-1"
                      />
                      <Input
                        value={bannerColor}
                        onChange={(e) => setBannerColor(e.target.value)}
                        disabled={saving}
                        aria-label="Banner color hex"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="customStatus">Custom Status</Label>
                  <Input
                    id="customStatus"
                    placeholder="What are you working on?"
                    value={customStatus}
                    onChange={(e) => setCustomStatus(e.target.value)}
                    disabled={saving}
                    maxLength={80}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="bio">Bio</Label>
                  <textarea
                    id="bio"
                    rows={3}
                    placeholder="Tell your community a bit about yourself..."
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    disabled={saving}
                    maxLength={300}
                    className="w-full rounded-md border border-zinc-700/80 bg-[#111216] px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus-visible:border-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/30"
                  />
                </div>

                <div className="flex justify-end pt-2">
                  <Button type="submit" disabled={saving}>
                    {saving ? (
                      <>
                        <Loader2 className="size-4 animate-spin" />
                        Saving...
                      </>
                    ) : (
                      <>
                        <Save className="size-4" />
                        Save Profile
                      </>
                    )}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
