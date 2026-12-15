import Link from 'next/link';
import { ArrowRight, Hash, Headphones, LogIn, ShieldCheck, Sparkles, UserPlus } from 'lucide-react';
import { ApiHealthCard } from '@/components/api-health-card';
import { Button } from '@/components/ui/button';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function HomePage() {
  let isSignedIn = false;
  try {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase.auth.getUser();
    isSignedIn = Boolean(data.user);
  } catch {
    isSignedIn = false;
  }

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-4 py-12">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(99,102,241,0.16),transparent_48%),radial-gradient(circle_at_bottom_right,rgba(139,92,246,0.12),transparent_42%)]" />

      <div className="relative z-10 w-full max-w-2xl space-y-6">
        <div className="space-y-3 text-center">
          <div className="mx-auto inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3.5 py-1 text-xs font-medium text-indigo-300">
            <Sparkles className="size-3.5" />
            Phase 2 — Authentication, Database Schema & RLS
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-zinc-50 sm:text-4xl">
            Aether Communication Platform
          </h1>
          <p className="mx-auto max-w-lg text-sm text-zinc-400">
            Real-time communities, private messaging, and WebRTC voice/video rooms engineered for
            persistent GoDaddy VPS hosting.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {isSignedIn ? (
              <Button asChild size="lg">
                <Link href="/app">
                  Open Workspace
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
            ) : (
              <>
                <Button asChild size="lg">
                  <Link href="/register">
                    <UserPlus className="size-4" />
                    Create Account
                  </Link>
                </Button>
                <Button asChild variant="secondary" size="lg">
                  <Link href="/login">
                    <LogIn className="size-4" />
                    Sign In
                  </Link>
                </Button>
              </>
            )}
          </div>
        </div>

        <ApiHealthCard />

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-zinc-800 bg-[#16181f] p-4">
            <Hash className="mb-2 size-4 text-indigo-400" />
            <h3 className="text-sm font-medium text-zinc-100">Normalized Schema</h3>
            <p className="mt-1 text-xs text-zinc-400">
              20 PostgreSQL tables with Drizzle migrations, indexes, and Supabase RLS policies.
            </p>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-[#16181f] p-4">
            <ShieldCheck className="mb-2 size-4 text-violet-400" />
            <h3 className="text-sm font-medium text-zinc-100">Supabase Auth</h3>
            <p className="mt-1 text-xs text-zinc-400">
              Registration, email verification, password reset, and protected SSR routes.
            </p>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-[#16181f] p-4">
            <Headphones className="mb-2 size-4 text-sky-400" />
            <h3 className="text-sm font-medium text-zinc-100">Persistent Realtime</h3>
            <p className="mt-1 text-xs text-zinc-400">
              Express + Socket.IO backend verified against Supabase tokens and Zod contracts.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
