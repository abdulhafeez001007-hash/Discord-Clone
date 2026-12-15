'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Check, Copy, Link2, Loader2, Trash2 } from 'lucide-react';
import type { InviteItem } from '@aether/shared';
import { apiRequest, ApiRequestError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Modal } from '@/components/ui/modal';

interface InviteModalProps {
  open: boolean;
  serverId: string;
  serverName: string;
  accessToken: string;
  onClose: () => void;
}

export function InviteModal({
  open,
  serverId,
  serverName,
  accessToken,
  onClose,
}: InviteModalProps) {
  const [invites, setInvites] = useState<InviteItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expiresInHours, setExpiresInHours] = useState<string>('24');
  const [maxUses, setMaxUses] = useState<string>('0');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const loadInvites = useCallback(async () => {
    if (!open) return;
    setLoading(true);
    setError(null);
    try {
      const list = await apiRequest<InviteItem[]>(`/api/v1/servers/${serverId}/invites`, {
        accessToken,
      });
      setInvites(list);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to load invites.');
    } finally {
      setLoading(false);
    }
  }, [open, serverId, accessToken]);

  useEffect(() => {
    void loadInvites();
  }, [loadInvites]);

  async function handleCreate() {
    setCreating(true);
    setError(null);
    try {
      const created = await apiRequest<InviteItem>(`/api/v1/servers/${serverId}/invites`, {
        method: 'POST',
        accessToken,
        body: {
          expiresInHours: expiresInHours === 'never' ? null : Number(expiresInHours),
          maxUses: maxUses === '0' ? null : Number(maxUses),
        },
      });
      setInvites((prev) => [created, ...prev]);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to create invite.');
    } finally {
      setCreating(false);
    }
  }

  async function handleRevoke(inviteId: string) {
    setError(null);
    try {
      await apiRequest(`/api/v1/servers/${serverId}/invites/${inviteId}`, {
        method: 'DELETE',
        accessToken,
      });
      setInvites((prev) => prev.filter((item) => item.id !== inviteId));
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to revoke invite.');
    }
  }

  async function copyLink(code: string) {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
    const url = `${origin}/invite/${code}`;
    await navigator.clipboard.writeText(url);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Invite people to ${serverName}`}
      description="Generate an invite link with optional expiration and usage limits."
    >
      <div className="space-y-5">
        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="rounded-xl border border-zinc-800 bg-[#111216] p-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="invite-expiry">Expire After</Label>
              <select
                id="invite-expiry"
                value={expiresInHours}
                onChange={(e) => setExpiresInHours(e.target.value)}
                className="flex h-9 w-full rounded-md border border-zinc-700/80 bg-[#16181f] px-3 text-xs text-zinc-100"
              >
                <option value="1">1 hour</option>
                <option value="6">6 hours</option>
                <option value="24">24 hours</option>
                <option value="168">7 days</option>
                <option value="never">Never</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="invite-max-uses">Max Uses</Label>
              <select
                id="invite-max-uses"
                value={maxUses}
                onChange={(e) => setMaxUses(e.target.value)}
                className="flex h-9 w-full rounded-md border border-zinc-700/80 bg-[#16181f] px-3 text-xs text-zinc-100"
              >
                <option value="0">No limit</option>
                <option value="1">1 use</option>
                <option value="5">5 uses</option>
                <option value="10">10 uses</option>
                <option value="25">25 uses</option>
                <option value="100">100 uses</option>
              </select>
            </div>
          </div>

          <Button onClick={() => void handleCreate()} disabled={creating} className="w-full">
            {creating ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Generating Invite...
              </>
            ) : (
              <>
                <Link2 className="size-4" />
                Generate Invite Link
              </>
            )}
          </Button>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
            Active Invites
          </p>

          {loading ? (
            <div className="h-16 animate-pulse rounded-lg bg-zinc-800/60" />
          ) : invites.length === 0 ? (
            <p className="rounded-lg border border-zinc-800 bg-[#111216] p-4 text-center text-xs text-zinc-500">
              No active invites yet. Generate one above.
            </p>
          ) : (
            <div className="space-y-2">
              {invites.map((inv) => (
                <div
                  key={inv.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-[#111216] px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-mono font-semibold text-indigo-300">/invite/{inv.code}</p>
                    <p className="text-zinc-400">
                      Uses: {inv.usesCount}
                      {inv.maxUses !== null ? ` / ${inv.maxUses}` : ' (unlimited)'}
                      {' · '}
                      {inv.expiresAt
                        ? `Expires ${new Date(inv.expiresAt).toLocaleString()}`
                        : 'Never expires'}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void copyLink(inv.code)}
                    >
                      {copiedCode === inv.code ? (
                        <>
                          <Check className="size-3.5 text-emerald-400" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="size-3.5" />
                          Copy
                        </>
                      )}
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Revoke invite"
                      onClick={() => void handleRevoke(inv.id)}
                      className="size-8 text-rose-400 hover:bg-rose-500/15 hover:text-rose-300"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
