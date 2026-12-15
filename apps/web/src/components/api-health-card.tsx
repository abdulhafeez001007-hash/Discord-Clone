'use client';

import { useCallback, useEffect, useState } from 'react';
import { Activity, AlertCircle, CheckCircle2, RefreshCw } from 'lucide-react';
import { healthResponseSchema, type HealthResponse } from '@aether/shared';
import { Button } from '@/components/ui/button';

type ConnectionState =
  | { status: 'loading' }
  | { status: 'connected'; data: HealthResponse }
  | { status: 'error'; message: string };

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export function ApiHealthCard() {
  const [state, setState] = useState<ConnectionState>({ status: 'loading' });

  const checkHealth = useCallback(async () => {
    setState({ status: 'loading' });
    try {
      const response = await fetch(`${API_BASE_URL}/health`, {
        cache: 'no-store',
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const json: unknown = await response.json();
      if (
        typeof json === 'object' &&
        json !== null &&
        'success' in json &&
        json.success === true &&
        'data' in json
      ) {
        const parsed = healthResponseSchema.safeParse(json.data);
        if (parsed.success) {
          setState({ status: 'connected', data: parsed.data });
          return;
        }
      }
      throw new Error('Unexpected API response format');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to reach backend API';
      setState({ status: 'error', message });
    }
  }, []);

  useEffect(() => {
    void checkHealth();
  }, [checkHealth]);

  return (
    <div className="rounded-xl border border-zinc-800 bg-[#16181f] p-5 shadow-lg">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400">
            <Activity className="size-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">Backend Gateway Status</h2>
            <p className="text-xs text-zinc-400">{API_BASE_URL}/health</p>
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void checkHealth()}>
          <RefreshCw className="size-3.5" />
          Check
        </Button>
      </div>

      <div className="mt-4 rounded-lg border border-zinc-800/80 bg-[#111216] p-3.5 text-xs">
        {state.status === 'loading' && (
          <div className="flex items-center gap-2 text-zinc-400">
            <span className="size-2 animate-pulse rounded-full bg-indigo-400" />
            Probing Express + Socket.IO backend...
          </div>
        )}
        {state.status === 'connected' && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-emerald-400">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <CheckCircle2 className="size-4" />
              Connected ({state.data.service} v{state.data.version})
            </span>
            <span className="text-zinc-400">Uptime: {state.data.uptimeSeconds}s</span>
          </div>
        )}
        {state.status === 'error' && (
          <div className="flex items-center gap-2 text-amber-400">
            <AlertCircle className="size-4 shrink-0" />
            <span>
              API offline ({state.message}). Start the backend with{' '}
              <code className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-200">
                npm run dev
              </code>
              .
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
