'use client';

import { Bell, CheckCheck } from 'lucide-react';
import type { NotificationItem } from '@aether/shared';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';

interface NotificationsModalProps {
  open: boolean;
  notifications: NotificationItem[];
  onClose: () => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
}

export function NotificationsModal({
  open,
  notifications,
  onClose,
  onMarkRead,
  onMarkAllRead,
}: NotificationsModalProps) {
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Notifications"
      description="Mentions, replies, direct messages, friend requests, and incoming calls."
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-xs text-zinc-400">
            {unreadCount} unread notification{unreadCount === 1 ? '' : 's'}
          </span>
          {unreadCount > 0 && (
            <Button size="sm" variant="secondary" onClick={onMarkAllRead}>
              <CheckCheck className="size-3.5" />
              Mark all read
            </Button>
          )}
        </div>

        {notifications.length === 0 ? (
          <div className="rounded-xl border border-zinc-800 bg-[#111216] p-8 text-center">
            <Bell className="mx-auto mb-2 size-7 text-zinc-500" />
            <p className="text-xs text-zinc-400">You are all caught up!</p>
          </div>
        ) : (
          <div className="max-h-96 space-y-2 overflow-y-auto">
            {notifications.map((n) => (
              <div
                key={n.id}
                onClick={() => {
                  if (!n.isRead) onMarkRead(n.id);
                }}
                className={`cursor-pointer rounded-lg border p-3 text-xs transition-colors ${
                  n.isRead
                    ? 'border-zinc-800/70 bg-[#111216]/60 text-zinc-400'
                    : 'border-indigo-500/40 bg-indigo-500/10 text-zinc-100'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{n.title}</span>
                  <span className="text-[10px] text-zinc-500">
                    {new Date(n.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="mt-1 text-zinc-300">{n.body}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
