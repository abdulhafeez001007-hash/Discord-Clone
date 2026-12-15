'use client';

import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Compass,
  ImagePlus,
  Link2,
  Loader2,
  Plus,
  Users,
} from 'lucide-react';
import {
  createServerSchema,
  type InvitePreview,
  type PublicServerSummary,
  type ServerDetail,
} from '@aether/shared';
import { apiRequest, apiUpload, ApiRequestError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Modal } from '@/components/ui/modal';

type ModalTab = 'create' | 'invite' | 'discover';

interface CreateJoinServerModalProps {
  open: boolean;
  initialTab?: ModalTab;
  accessToken: string;
  onClose: () => void;
  onServerJoined: (server: ServerDetail) => void;
}

function extractInviteCode(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/\/invite\/([A-Za-z0-9_-]+)/);
  if (match?.[1]) return match[1];
  return trimmed;
}

export function CreateJoinServerModal({
  open,
  initialTab = 'create',
  accessToken,
  onClose,
  onServerJoined,
}: CreateJoinServerModalProps) {
  const [tab, setTab] = useState<ModalTab>(initialTab);
  const [error, setError] = useState<string | null>(null);

  // Create state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [iconFile, setIconFile] = useState<File | null>(null);
  const [iconPreview, setIconPreview] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Invite state
  const [inviteInput, setInviteInput] = useState('');
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [joiningInvite, setJoiningInvite] = useState(false);

  // Discover state
  const [publicServers, setPublicServers] = useState<PublicServerSummary[]>([]);
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [joiningServerId, setJoiningServerId] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setError(null);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open || tab !== 'discover') return;
    let active = true;
    setDiscoverLoading(true);
    setError(null);
    apiRequest<PublicServerSummary[]>('/api/v1/servers/discover', { accessToken })
      .then((list) => {
        if (active) setPublicServers(list);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load public communities.');
        }
      })
      .finally(() => {
        if (active) setDiscoverLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open, tab, accessToken]);

  function handleIconSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    setIconFile(file);
    if (file) {
      const reader = new FileReader();
      reader.onload = () => setIconPreview(typeof reader.result === 'string' ? reader.result : null);
      reader.readAsDataURL(file);
    } else {
      setIconPreview(null);
    }
  }

  async function handleCreateSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const parsed = createServerSchema.safeParse({
      name,
      description: description.trim() || null,
      isPublic,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please enter a valid server name.');
      return;
    }

    setCreating(true);
    try {
      let created = await apiRequest<ServerDetail>('/api/v1/servers', {
        method: 'POST',
        accessToken,
        body: parsed.data,
      });

      if (iconFile) {
        const fd = new FormData();
        fd.append('icon', iconFile);
        created = await apiUpload<ServerDetail>(
          `/api/v1/servers/${created.id}/icon`,
          fd,
          accessToken,
        );
      }

      setName('');
      setDescription('');
      setIsPublic(false);
      setIconFile(null);
      setIconPreview(null);
      onServerJoined(created);
      onClose();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to create server.');
    } finally {
      setCreating(false);
    }
  }

  async function handlePreviewInvite(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setPreview(null);

    const code = extractInviteCode(inviteInput);
    if (!code) {
      setError('Enter an invite link or code.');
      return;
    }

    setPreviewLoading(true);
    try {
      const data = await apiRequest<InvitePreview>(`/api/v1/invites/${encodeURIComponent(code)}`);
      setPreview(data);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Invite not found.');
    } finally {
      setPreviewLoading(false);
    }
  }

  async function handleJoinInvite() {
    if (!preview) return;
    setError(null);
    setJoiningInvite(true);
    try {
      const server = await apiRequest<ServerDetail>(
        `/api/v1/invites/${encodeURIComponent(preview.code)}/join`,
        {
          method: 'POST',
          accessToken,
        },
      );
      setInviteInput('');
      setPreview(null);
      onServerJoined(server);
      onClose();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Could not join server.');
    } finally {
      setJoiningInvite(false);
    }
  }

  async function handleJoinPublic(serverId: string) {
    setError(null);
    setJoiningServerId(serverId);
    try {
      const server = await apiRequest<ServerDetail>(`/api/v1/servers/${serverId}/join`, {
        method: 'POST',
        accessToken,
      });
      onServerJoined(server);
      onClose();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Could not join server.');
    } finally {
      setJoiningServerId(null);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add or Join a Community"
      description="Create your own server, redeem an invite link, or discover public spaces."
    >
      <div className="mb-5 grid grid-cols-3 gap-1.5 rounded-lg bg-[#111216] p-1">
        <button
          type="button"
          onClick={() => {
            setTab('create');
            setError(null);
          }}
          className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-medium transition-colors ${
            tab === 'create' ? 'bg-indigo-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Plus className="size-3.5" />
          Create
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('invite');
            setError(null);
          }}
          className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-medium transition-colors ${
            tab === 'invite' ? 'bg-indigo-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Link2 className="size-3.5" />
          Invite
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('discover');
            setError(null);
          }}
          className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-medium transition-colors ${
            tab === 'discover' ? 'bg-indigo-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Compass className="size-3.5" />
          Discover
        </button>
      </div>

      {error && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {tab === 'create' && (
        <form onSubmit={(e) => void handleCreateSubmit(e)} className="space-y-4">
          <div className="flex items-center gap-4">
            <label className="group relative flex size-16 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-zinc-700 bg-[#111216] transition-colors hover:border-indigo-500">
              {iconPreview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={iconPreview} alt="Server icon preview" className="size-full object-cover" />
              ) : (
                <ImagePlus className="size-6 text-zinc-400 group-hover:text-indigo-400" />
              )}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleIconSelect}
                className="hidden"
                disabled={creating}
              />
            </label>
            <div className="text-xs text-zinc-400">
              <p className="font-medium text-zinc-200">Server Icon (optional)</p>
              <p>PNG, JPEG, WEBP, or GIF up to 5 MB.</p>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="server-name">Server Name</Label>
            <Input
              id="server-name"
              placeholder="e.g. Engineering Guild"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={creating}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="server-desc">Description</Label>
            <textarea
              id="server-desc"
              rows={2}
              placeholder="What is this community about?"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={creating}
              maxLength={300}
              className="w-full rounded-md border border-zinc-700/80 bg-[#111216] px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus-visible:border-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/30"
            />
          </div>

          <label className="flex items-center justify-between rounded-lg border border-zinc-800 bg-[#111216] px-3.5 py-2.5 text-xs">
            <div>
              <p className="font-medium text-zinc-200">Public Community</p>
              <p className="text-zinc-400">Allow users to discover and join without an invite.</p>
            </div>
            <input
              type="checkbox"
              checked={isPublic}
              onChange={(e) => setIsPublic(e.target.checked)}
              disabled={creating}
              className="size-4 accent-indigo-600"
            />
          </label>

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
                'Create Server'
              )}
            </Button>
          </div>
        </form>
      )}

      {tab === 'invite' && (
        <div className="space-y-4">
          <form onSubmit={(e) => void handlePreviewInvite(e)} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="invite-code">Invite Link or Code</Label>
              <div className="flex gap-2">
                <Input
                  id="invite-code"
                  placeholder="https://.../invite/aB3x9Z1q or aB3x9Z1q"
                  value={inviteInput}
                  onChange={(e) => setInviteInput(e.target.value)}
                  disabled={previewLoading || joiningInvite}
                />
                <Button type="submit" variant="secondary" disabled={previewLoading || joiningInvite}>
                  {previewLoading ? <Loader2 className="size-4 animate-spin" /> : 'Lookup'}
                </Button>
              </div>
            </div>
          </form>

          {preview && (
            <div className="rounded-xl border border-zinc-800 bg-[#111216] p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex size-12 items-center justify-center overflow-hidden rounded-xl bg-indigo-600 font-bold text-white">
                    {preview.server.iconUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={preview.server.iconUrl}
                        alt={preview.server.name}
                        className="size-full object-cover"
                      />
                    ) : (
                      preview.server.name.slice(0, 2).toUpperCase()
                    )}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-zinc-100">{preview.server.name}</p>
                    <p className="flex items-center gap-1 text-xs text-zinc-400">
                      <Users className="size-3" />
                      {preview.server.memberCount} members
                    </p>
                  </div>
                </div>

                <Button
                  onClick={() => void handleJoinInvite()}
                  disabled={joiningInvite || preview.isExpired || preview.isExhausted}
                >
                  {joiningInvite ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : preview.isExpired ? (
                    'Expired'
                  ) : preview.isExhausted ? (
                    'Limit Reached'
                  ) : (
                    'Join Server'
                  )}
                </Button>
              </div>
              {preview.server.description && (
                <p className="mt-3 text-xs text-zinc-400">{preview.server.description}</p>
              )}
            </div>
          )}
        </div>
      )}

      {tab === 'discover' && (
        <div className="space-y-3">
          {discoverLoading ? (
            <div className="space-y-2">
              <div className="h-16 animate-pulse rounded-lg bg-zinc-800/60" />
              <div className="h-16 animate-pulse rounded-lg bg-zinc-800/60" />
            </div>
          ) : publicServers.length === 0 ? (
            <div className="rounded-lg border border-zinc-800 bg-[#111216] p-6 text-center text-xs text-zinc-400">
              No public communities found yet. Create one and mark it public!
            </div>
          ) : (
            publicServers.map((srv) => (
              <div
                key={srv.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-[#111216] p-3.5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-indigo-600 text-xs font-bold text-white">
                    {srv.iconUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={srv.iconUrl} alt={srv.name} className="size-full object-cover" />
                    ) : (
                      srv.name.slice(0, 2).toUpperCase()
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-zinc-100">{srv.name}</p>
                    <p className="truncate text-xs text-zinc-400">
                      {srv.memberCount} members
                      {srv.description ? ` · ${srv.description}` : ''}
                    </p>
                  </div>
                </div>

                <Button
                  size="sm"
                  variant={srv.isMember ? 'secondary' : 'default'}
                  disabled={srv.isMember || joiningServerId === srv.id}
                  onClick={() => void handleJoinPublic(srv.id)}
                >
                  {joiningServerId === srv.id ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : srv.isMember ? (
                    'Joined'
                  ) : (
                    'Join'
                  )}
                </Button>
              </div>
            ))
          )}
        </div>
      )}
    </Modal>
  );
}
