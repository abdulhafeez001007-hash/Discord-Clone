import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { DEFAULT_MEMBER_PERMISSIONS } from '@aether/shared';
import { profiles } from './users.js';

export const servers = pgTable(
  'servers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    description: text('description'),
    iconUrl: text('icon_url'),
    bannerUrl: text('banner_url'),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    isPublic: boolean('is_public').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('servers_owner_idx').on(table.ownerId)],
);

export const roles = pgTable(
  'roles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    serverId: uuid('server_id')
      .notNull()
      .references(() => servers.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    color: text('color').notNull().default('#94a3b8'),
    position: integer('position').notNull().default(0),
    permissions: bigint('permissions', { mode: 'bigint' })
      .notNull()
      .default(sql.raw(DEFAULT_MEMBER_PERMISSIONS.toString())),
    isDefault: boolean('is_default').notNull().default(false),
    isHoisted: boolean('is_hoisted').notNull().default(false),
    isMentionable: boolean('is_mentionable').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('roles_server_position_idx').on(table.serverId, table.position)],
);

export const serverMembers = pgTable(
  'server_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    serverId: uuid('server_id')
      .notNull()
      .references(() => servers.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    nickname: text('nickname'),
    isMuted: boolean('is_muted').notNull().default(false),
    isDeafened: boolean('is_deafened').notNull().default(false),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('server_members_server_user_unique_idx').on(table.serverId, table.userId),
    index('server_members_user_idx').on(table.userId),
  ],
);

export const serverMemberRoles = pgTable(
  'server_member_roles',
  {
    memberId: uuid('member_id')
      .notNull()
      .references(() => serverMembers.id, { onDelete: 'cascade' }),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
  },
  (table) => [primaryKey({ columns: [table.memberId, table.roleId] })],
);

export const serverBans = pgTable(
  'server_bans',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    serverId: uuid('server_id')
      .notNull()
      .references(() => servers.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    bannedBy: uuid('banned_by').references(() => profiles.id, { onDelete: 'set null' }),
    reason: text('reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('server_bans_server_user_unique_idx').on(table.serverId, table.userId)],
);
