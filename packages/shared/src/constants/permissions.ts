/**
 * Bitmask permission flags for servers and channels.
 * Stored as bigint in PostgreSQL so permissions can be
 * combined cleanly with bitwise operations across server roles and channel overrides.
 */
export const PERMISSIONS = {
  VIEW_CHANNEL: 1n << 0n,
  SEND_MESSAGES: 1n << 1n,
  MANAGE_MESSAGES: 1n << 2n,
  ATTACH_FILES: 1n << 3n,
  ADD_REACTIONS: 1n << 4n,
  CONNECT_VOICE: 1n << 5n,
  SPEAK_VOICE: 1n << 6n,
  VIDEO_VOICE: 1n << 7n,
  SCREEN_SHARE: 1n << 8n,
  MUTE_MEMBERS: 1n << 9n,
  KICK_MEMBERS: 1n << 10n,
  BAN_MEMBERS: 1n << 11n,
  MANAGE_CHANNELS: 1n << 12n,
  MANAGE_ROLES: 1n << 13n,
  MANAGE_SERVER: 1n << 14n,
  CREATE_INVITES: 1n << 15n,
  ADMINISTRATOR: 1n << 30n,
} as const;

export type PermissionKey = keyof typeof PERMISSIONS;

export interface PermissionMeta {
  key: PermissionKey;
  label: string;
  description: string;
  category: 'general' | 'text' | 'voice' | 'moderation';
}

export const PERMISSION_CATALOG: PermissionMeta[] = [
  {
    key: 'VIEW_CHANNEL',
    label: 'View Channels',
    description: 'Allows members to view channels and read message history.',
    category: 'general',
  },
  {
    key: 'CREATE_INVITES',
    label: 'Create Invites',
    description: 'Allows members to generate invite links for this server.',
    category: 'general',
  },
  {
    key: 'MANAGE_CHANNELS',
    label: 'Manage Channels',
    description: 'Create, edit, organize, and delete channels and categories.',
    category: 'general',
  },
  {
    key: 'MANAGE_ROLES',
    label: 'Manage Roles',
    description: 'Create, edit, and assign roles below your highest role.',
    category: 'general',
  },
  {
    key: 'MANAGE_SERVER',
    label: 'Manage Server',
    description: 'Update server name, description, icon, and public discovery.',
    category: 'general',
  },
  {
    key: 'SEND_MESSAGES',
    label: 'Send Messages',
    description: 'Allows sending messages in text and announcement channels.',
    category: 'text',
  },
  {
    key: 'ATTACH_FILES',
    label: 'Attach Files',
    description: 'Allows uploading images and file attachments.',
    category: 'text',
  },
  {
    key: 'ADD_REACTIONS',
    label: 'Add Reactions',
    description: 'Allows reacting to messages with emoji.',
    category: 'text',
  },
  {
    key: 'MANAGE_MESSAGES',
    label: 'Manage Messages',
    description: 'Delete or pin messages sent by other members.',
    category: 'text',
  },
  {
    key: 'CONNECT_VOICE',
    label: 'Connect to Voice',
    description: 'Join voice and video channels.',
    category: 'voice',
  },
  {
    key: 'SPEAK_VOICE',
    label: 'Speak',
    description: 'Transmit microphone audio in voice calls.',
    category: 'voice',
  },
  {
    key: 'VIDEO_VOICE',
    label: 'Video',
    description: 'Turn on camera inside voice and video channels.',
    category: 'voice',
  },
  {
    key: 'SCREEN_SHARE',
    label: 'Screen Share',
    description: 'Share screen or application windows during calls.',
    category: 'voice',
  },
  {
    key: 'MUTE_MEMBERS',
    label: 'Mute Voice Members',
    description: 'Mute other participants in voice channels.',
    category: 'moderation',
  },
  {
    key: 'KICK_MEMBERS',
    label: 'Kick Members',
    description: 'Remove members from the server.',
    category: 'moderation',
  },
  {
    key: 'BAN_MEMBERS',
    label: 'Ban Members',
    description: 'Permanently ban and unban members from the server.',
    category: 'moderation',
  },
  {
    key: 'ADMINISTRATOR',
    label: 'Administrator',
    description: 'Grants every permission and bypasses channel-specific restrictions.',
    category: 'moderation',
  },
];

export const DEFAULT_MEMBER_PERMISSIONS =
  PERMISSIONS.VIEW_CHANNEL |
  PERMISSIONS.SEND_MESSAGES |
  PERMISSIONS.ATTACH_FILES |
  PERMISSIONS.ADD_REACTIONS |
  PERMISSIONS.CONNECT_VOICE |
  PERMISSIONS.SPEAK_VOICE |
  PERMISSIONS.VIDEO_VOICE |
  PERMISSIONS.SCREEN_SHARE |
  PERMISSIONS.CREATE_INVITES;

export function hasPermission(userPermissions: bigint, required: bigint): boolean {
  if ((userPermissions & PERMISSIONS.ADMINISTRATOR) === PERMISSIONS.ADMINISTRATOR) {
    return true;
  }
  return (userPermissions & required) === required;
}
