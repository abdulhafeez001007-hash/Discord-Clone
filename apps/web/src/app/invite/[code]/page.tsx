'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { AlertCircle, ArrowRight, Loader2, Sparkles, Users } from 'lucide-react';
import type { InvitePreview, ServerDetail } from '@aether/shared';
import { apiRequest, ApiRequestError } from '@/lib/api';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';

export default function InviteLandingPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const code = typeof params.code === 'string' ? params.code : '';

  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!code) return;
    let active = true;
    setLoading(true);
    setError(null);

    apiRequest<InvitePreview>(`/api/v1/invites/${encodeURIComponent(code)}`)
      .then((data) => {
        if (active) setPreview(data);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof ApiRequestError ? err.message : 'Invite could not be loaded.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [code]);

  async function handleAccept() {
    if (!code) return;
    setError(null);
    setJoining(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data } = await supabase.auth.getSession();

      if (!data.session) {
        router.push(`/login?redirectTo=${encodeURIComponent(`/invite/${code}`)}`);
        return;
      }

      await apiRequest<ServerDetail>(`/api/v1/invites/${encodeURIComponent(code)}/join`, {
        method: 'POST',
        accessToken: data.session.access_token,
      });

      router.push('/app');
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Could not accept invite.');
    } finally {
      setJoining(false);
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center bg-[#111216] px-4 py-12">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(99,102,241,0.16),transparent_50%)]" />

      <div className="relative z-10 w-full max-w-md rounded-xl border border-zinc-800 bg-[#16181f] p-6 text-center shadow-2xl">
        <div className="mx-auto mb-4 inline-flex items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-300">
          <Sparkles className="size-3.5" />
          Aether Server Invite
        </div>

        {loading ? (
          <div className="flex flex-col items-center gap-3 py-8 text-xs text-zinc-400">
            <Loader2 className="size-6 animate-spin text-indigo-400" />
            Checking invite link...
          </div>
        ) : error && !preview ? (
          <div className="space-y-4 py-4">
            <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-rose-500/15 text-rose-400">
              <AlertCircle className="size-6" />
            </div>
            <p className="text-sm text-zinc-200">{error}</p>
            <Button asChild variant="secondary" className="w-full">
              <Link href="/app">Back to Aether</Link>
            </Button>
          </div>
        ) : preview ? (
          <div className="space-y-5">
            <div className="mx-auto flex size-20 items-center justify-center overflow-hidden rounded-2xl bg-indigo-600 text-2xl font-bold text-white shadow-lg">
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
              <p className="text-xs uppercase tracking-wider text-zinc-400">
                You have been invited to join
              </p>
              <h1 className="mt-1 text-2xl font-bold text-zinc-50">{preview.server.name}</h1>
              {preview.server.description && (
                <p className="mt-2 text-xs text-zinc-400">{preview.server.description}</p>
              )}
              <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-zinc-800/80 px-3 py-1 text-xs text-zinc-300">
                <Users className="size-3.5 text-emerald-400" />
                {preview.server.memberCount} members
              </p>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-left text-xs text-rose-300">
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <Button
              onClick={() => void handleAccept()}
              disabled={joining || preview.isExpired || preview.isExhausted}
              className="w-full"
              size="lg"
            >
              {joining ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Joining...
                </>
              ) : preview.isExpired ? (
                'Invite Expired'
              ) : preview.isExhausted ? (
                'Invite Limit Reached'
              ) : (
                <>
                  Accept Invite
                  <ArrowRight className="size-4" />
                </>
              )}
            </Button>
          </div>
        ) : null}
      </div>
    </main>
  );
}
