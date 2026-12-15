import Link from 'next/link';
import { Sparkles } from 'lucide-react';

interface AuthShellProps {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}

export function AuthShell({ title, subtitle, children }: AuthShellProps) {
  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#111216] px-4 py-10">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(99,102,241,0.18),transparent_45%),radial-gradient(circle_at_bottom_right,rgba(139,92,246,0.14),transparent_45%)]" />

      <div className="relative z-10 w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <Link
            href="/"
            className="mb-4 inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3.5 py-1.5 text-xs font-semibold text-indigo-300 transition-colors hover:bg-indigo-500/20"
          >
            <Sparkles className="size-3.5" />
            Aether
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-50">{title}</h1>
          <p className="mt-1.5 text-sm text-zinc-400">{subtitle}</p>
        </div>

        <div className="rounded-xl border border-zinc-800/90 bg-[#16181f] p-6 shadow-2xl">
          {children}
        </div>
      </div>
    </main>
  );
}
