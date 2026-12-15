'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AlertCircle, CheckCircle2, Loader2, Mail } from 'lucide-react';
import { forgotPasswordSchema } from '@aether/shared';
import { AuthShell } from '@/components/auth/auth-shell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiRequest, ApiRequestError } from '@/lib/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [devResetUrl, setDevResetUrl] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setDevResetUrl(null);

    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please enter a valid email.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiRequest<{ message: string; devResetUrl?: string }>(
        '/api/v1/auth/forgot-password',
        {
          method: 'POST',
          body: parsed.data,
        },
      );
      if (res.devResetUrl) {
        setDevResetUrl(res.devResetUrl);
      }
      setSent(true);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setError(err.message);
      } else {
        setError('Unable to send reset email right now.');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter your email and we will send you a recovery link"
    >
      {sent ? (
        <div className="space-y-4 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400">
            <CheckCircle2 className="size-6" />
          </div>
          <p className="text-sm text-zinc-300">
            {devResetUrl
              ? 'Supabase email rate limit was reached in local dev. Click below to open your password reset link directly:'
              : (
                  <>
                    If an account exists for{' '}
                    <span className="font-semibold text-zinc-100">{email}</span>, check your inbox
                    for the password reset link.
                  </>
                )}
          </p>
          {devResetUrl && (
            <Button asChild className="w-full">
              <a href={devResetUrl}>Open Password Reset Link</a>
            </Button>
          )}
          <Button asChild variant="secondary" className="w-full">
            <Link href="/login">Return to Sign In</Link>
          </Button>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={loading}
              required
            />
          </div>

          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Sending reset link...
              </>
            ) : (
              <>
                <Mail className="size-4" />
                Send Reset Link
              </>
            )}
          </Button>

          <p className="pt-2 text-center text-xs text-zinc-400">
            Remembered your password?{' '}
            <Link href="/login" className="font-semibold text-indigo-400 hover:text-indigo-300">
              Sign in
            </Link>
          </p>
        </form>
      )}
    </AuthShell>
  );
}
