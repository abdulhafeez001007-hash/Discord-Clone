import type { UserStatus } from '@aether/shared';
import { cn } from '@/lib/utils';

const STATUS_DOT_MAP: Record<UserStatus, string> = {
  online: 'bg-emerald-400',
  idle: 'bg-amber-400',
  dnd: 'bg-rose-500',
  offline: 'bg-zinc-500',
};

interface UserAvatarProps {
  name: string;
  avatarUrl?: string | null;
  status?: UserStatus;
  size?: 'sm' | 'md' | 'lg';
  showStatus?: boolean;
  className?: string;
}

export function UserAvatar({
  name,
  avatarUrl,
  status = 'offline',
  size = 'md',
  showStatus = true,
  className,
}: UserAvatarProps) {
  const initials = (name || 'A')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const sizeClass =
    size === 'sm' ? 'size-8 text-xs' : size === 'lg' ? 'size-16 text-lg' : 'size-9 text-xs';
  const dotClass =
    size === 'sm' ? 'size-2.5' : size === 'lg' ? 'size-4' : 'size-3';

  return (
    <div className={cn('relative inline-flex shrink-0 items-center justify-center', className)}>
      {avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={avatarUrl}
          alt={name}
          className={cn('rounded-full bg-zinc-800 object-cover', sizeClass)}
        />
      ) : (
        <div
          className={cn(
            'flex items-center justify-center rounded-full bg-gradient-to-br from-orange-500 to-amber-600 font-semibold text-white',
            sizeClass,
          )}
        >
          {initials}
        </div>
      )}

      {showStatus && (
        <span
          className={cn(
            'absolute -bottom-0.5 -right-0.5 rounded-full border-2 border-[#110d0b]',
            dotClass,
            STATUS_DOT_MAP[status],
          )}
        />
      )}
    </div>
  );
}
