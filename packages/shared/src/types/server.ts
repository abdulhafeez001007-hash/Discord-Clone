import type { UserStatus } from '../schemas/auth.js';

export interface RoleSummary {
  id: string;
  serverId: string;
  name: string;
  color: string;
  position: number;
  permissions: string;
  isDefault: boolean;
  isHoisted: boolean;
  isMentionable: boolean;
}

export interface ChannelPermissionOverrideItem {
  id: string;
  channelId: string;
  targetType: 'role' | 'member';
  targetId: string;
  allow: string;
  deny: string;
}

export interface ChannelPreview {
  id: string;
  serverId: string;
  categoryId: string | null;
  name: string;
  topic: string | null;
  type: 'text' | 'voice' | 'announcement';
  isPrivate: boolean;
  position: number;
  slowmodeSeconds: number;
  myPermissions: string;
}

export interface ChannelDetail extends ChannelPreview {
  overrides: ChannelPermissionOverrideItem[];
}

export interface ChannelCategoryPreview {
  id: string;
  serverId: string;
  name: string;
  position: number;
}

export interface ServerSummary {
  id: string;
  name: string;
  description: string | null;
  iconUrl: string | null;
  bannerUrl: string | null;
  ownerId: string;
  isPublic: boolean;
  memberCount: number;
  isOwner: boolean;
  myPermissions: string;
  defaultChannelId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ServerDetail extends ServerSummary {
  roles: RoleSummary[];
  categories: ChannelCategoryPreview[];
  channels: ChannelPreview[];
}

export interface PublicServerSummary {
  id: string;
  name: string;
  description: string | null;
  iconUrl: string | null;
  memberCount: number;
  isMember: boolean;
}

export interface ServerMemberItem {
  id: string;
  serverId: string;
  userId: string;
  nickname: string | null;
  isOwner: boolean;
  joinedAt: string;
  user: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string | null;
    status: UserStatus;
    customStatus: string | null;
  };
  roles: RoleSummary[];
}

export interface InviteItem {
  id: string;
  code: string;
  serverId: string;
  inviterId: string | null;
  maxUses: number | null;
  usesCount: number;
  expiresAt: string | null;
  createdAt: string;
  inviter: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string | null;
  } | null;
}

export interface InvitePreview {
  code: string;
  expiresAt: string | null;
  maxUses: number | null;
  usesCount: number;
  isExpired: boolean;
  isExhausted: boolean;
  server: {
    id: string;
    name: string;
    description: string | null;
    iconUrl: string | null;
    memberCount: number;
  };
}

export interface ServerBanItem {
  id: string;
  serverId: string;
  userId: string;
  reason: string | null;
  createdAt: string;
  user: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string | null;
  };
}
