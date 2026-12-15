'use client';

import { useState } from 'react';
import { AlertCircle, Hash, Loader2, Search } from 'lucide-react';
import type { ChannelPreview, MessageItem } from '@aether/shared';
import { apiRequest, ApiRequestError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';

interface SearchMessagesModalProps {
  open: boolean;
  serverId: string;
  serverName: string;
  channels: ChannelPreview[];
  accessToken: string;
  onClose: () => void;
  onJumpToChannel: (channelId: string) => void;
}

export function SearchMessagesModal({
  open,
  serverId,
  serverName,
  channels,
  accessToken,
  onClose,
  onJumpToChannel,
}: SearchMessagesModalProps) {
  const [query, setQuery] = useState('');
  const [channelId, setChannelId] = useState('');
  const [results, setResults] = useState<MessageItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const channelMap = new Map(channels.map((c) => [c.id, c]));

  async function handleSearch(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!query.trim()) return;

    setSearching(true);
    setError(null);
    setHasSearched(true);
    try {
      const params = new URLSearchParams({ q: query.trim() });
      if (channelId) params.set('channelId', channelId);
      const data = await apiRequest<MessageItem[]>(
        `/api/v1/servers/${serverId}/messages/search?${params.toString()}`,
        { accessToken },
      );
      setResults(data);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Search failed.');
    } finally {
      setSearching(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Search messages in ${serverName}`}
      description="Search across all channels you have permission to view."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={(e) => void handleSearch(e)} className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Input
            placeholder="Search keyword or phrase..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="flex-1 min-w-[200px]"
            autoFocus
          />
          <select
            value={channelId}
            onChange={(e) => setChannelId(e.target.value)}
            className="h-10 rounded-md border border-zinc-700/80 bg-[#111216] px-3 text-xs text-zinc-100"
          >
            <option value="">All channels</option>
            {channels
              .filter((c) => c.type !== 'voice')
              .map((c) => (
                <option key={c.id} value={c.id}>
                  #{c.name}
                </option>
              ))}
          </select>
          <Button type="submit" disabled={searching || !query.trim()}>
            {searching ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Search className="size-4" />
            )}
            Search
          </Button>
        </div>
      </form>

      {error && (
        <div className="mt-4 flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
          <AlertCircle className="size-4 shrink-0" />
          {error}
        </div>
      )}

      <div className="mt-4 max-h-80 space-y-2 overflow-y-auto">
        {searching ? (
          <div className="h-24 animate-pulse rounded-lg bg-zinc-800/60" />
        ) : hasSearched && results.length === 0 ? (
          <div className="rounded-lg border border-zinc-800 bg-[#111216] p-6 text-center text-xs text-zinc-400">
            No matching messages found.
          </div>
        ) : (
          results.map((msg) => {
            const ch = msg.channelId ? channelMap.get(msg.channelId) : null;
            return (
              <div
                key={msg.id}
                className="flex items-start justify-between gap-3 rounded-lg border border-zinc-800 bg-[#111216] p-3 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-zinc-400">
                    <span className="font-semibold text-zinc-100">
                      {msg.author?.displayName ?? 'User'}
                    </span>
                    {ch && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-indigo-300">
                        <Hash className="size-2.5" />
                        {ch.name}
                      </span>
                    )}
                    <span>{new Date(msg.createdAt).toLocaleString()}</span>
                  </div>
                  <p className="mt-1.5 break-words text-zinc-200">{msg.content}</p>
                </div>
                {msg.channelId && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      onJumpToChannel(msg.channelId!);
                      onClose();
                    }}
                  >
                    Open
                  </Button>
                )}
              </div>
            );
          })
        )}
      </div>
    </Modal>
  );
}
