import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { DEFAULT_MEMBER_PERMISSIONS, PERMISSIONS, hasPermission } from '@aether/shared';
import { createApp } from '../../app.js';
import { computeChannelPermissions, type ServerMemberContext } from '../../lib/permissions.js';

function makeContext(overrides?: Partial<ServerMemberContext>): ServerMemberContext {
  const everyoneRoleId = '11111111-1111-1111-1111-111111111111';
  const modRoleId = '22222222-2222-2222-2222-222222222222';
  return {
    server: {
      id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      name: 'Test Server',
      description: null,
      iconUrl: null,
      bannerUrl: null,
      ownerId: '99999999-9999-9999-9999-999999999999',
      isPublic: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    member: {
      id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
      serverId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      userId: '33333333-3333-3333-3333-333333333333',
      nickname: null,
      isMuted: false,
      isDeafened: false,
      joinedAt: new Date(),
    },
    isOwner: false,
    permissions: DEFAULT_MEMBER_PERMISSIONS,
    highestRolePosition: 5,
    memberRoles: [
      {
        id: everyoneRoleId,
        serverId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        name: '@everyone',
        color: '#94a3b8',
        position: 0,
        permissions: DEFAULT_MEMBER_PERMISSIONS,
        isDefault: true,
        isHoisted: false,
        isMentionable: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: modRoleId,
        serverId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        name: 'VIP',
        color: '#8b5cf6',
        position: 5,
        permissions: DEFAULT_MEMBER_PERMISSIONS,
        isDefault: false,
        isHoisted: false,
        isMentionable: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ],
    ...overrides,
  };
}

describe('computeChannelPermissions', () => {
  const channelId = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

  it('denies private channel access unless explicitly allowed by role or member override', () => {
    const ctx = makeContext();
    const perms = computeChannelPermissions(ctx, { id: channelId, isPrivate: true }, []);
    expect(perms).toBe(0n);
  });

  it('grants private channel access when member has an allowed custom role override', () => {
    const ctx = makeContext();
    const perms = computeChannelPermissions(
      ctx,
      { id: channelId, isPrivate: true },
      [
        {
          id: 'o1',
          channelId,
          targetType: 'role',
          targetId: '11111111-1111-1111-1111-111111111111',
          allow: 0n,
          deny: PERMISSIONS.VIEW_CHANNEL,
        },
        {
          id: 'o2',
          channelId,
          targetType: 'role',
          targetId: '22222222-2222-2222-2222-222222222222',
          allow: PERMISSIONS.VIEW_CHANNEL,
          deny: 0n,
        },
      ],
    );

    expect(hasPermission(perms, PERMISSIONS.VIEW_CHANNEL)).toBe(true);
    expect(hasPermission(perms, PERMISSIONS.SEND_MESSAGES)).toBe(true);
  });

  it('applies member-specific deny overrides over role allows', () => {
    const ctx = makeContext();
    const perms = computeChannelPermissions(
      ctx,
      { id: channelId, isPrivate: false },
      [
        {
          id: 'o1',
          channelId,
          targetType: 'role',
          targetId: '22222222-2222-2222-2222-222222222222',
          allow: PERMISSIONS.SEND_MESSAGES,
          deny: 0n,
        },
        {
          id: 'o2',
          channelId,
          targetType: 'member',
          targetId: ctx.member.userId,
          allow: 0n,
          deny: PERMISSIONS.SEND_MESSAGES,
        },
      ],
    );

    expect(hasPermission(perms, PERMISSIONS.VIEW_CHANNEL)).toBe(true);
    expect(hasPermission(perms, PERMISSIONS.SEND_MESSAGES)).toBe(false);
  });

  it('bypasses private restrictions for server owners', () => {
    const ctx = makeContext({ isOwner: true });
    const perms = computeChannelPermissions(ctx, { id: channelId, isPrivate: true }, []);
    expect(hasPermission(perms, PERMISSIONS.VIEW_CHANNEL)).toBe(true);
    expect(hasPermission(perms, PERMISSIONS.ADMINISTRATOR)).toBe(true);
  });
});

describe('Channels & Roles route protection', () => {
  const app = createApp();

  it('rejects unauthenticated GET /api/v1/channels/:id with 401', async () => {
    const res = await request(app).get('/api/v1/channels/11111111-1111-1111-1111-111111111111');
    expect(res.status).toBe(401);
  });

  it('rejects unauthenticated POST /api/v1/servers/:id/roles with 401', async () => {
    const res = await request(app)
      .post('/api/v1/servers/11111111-1111-1111-1111-111111111111/roles')
      .send({ name: 'Moderator' });
    expect(res.status).toBe(401);
  });
});
