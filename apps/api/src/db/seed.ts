import { eq } from 'drizzle-orm';
import { DEFAULT_MEMBER_PERMISSIONS, PERMISSIONS } from '@aether/shared';
import { closeDatabase, getDb } from './index.js';
import {
  channelCategories,
  channels,
  messages,
  profiles,
  roles,
  serverMemberRoles,
  serverMembers,
  servers,
} from './schema/index.js';
import { getSupabaseAdmin } from '../lib/supabase.js';

const DEMO_EMAIL = 'demo@aether.local';
const DEMO_PASSWORD = 'DemoPassword123!';
const DEMO_USERNAME = 'aether_founder';
const DEMO_DISPLAY_NAME = 'Aether Founder';

async function ensureStorageBuckets() {
  const supabase = getSupabaseAdmin();
  const buckets = [
    { name: 'avatars', public: true, fileSizeLimit: 5 * 1024 * 1024 },
    { name: 'server-icons', public: true, fileSizeLimit: 5 * 1024 * 1024 },
    { name: 'attachments', public: false, fileSizeLimit: 25 * 1024 * 1024 },
  ];

  const { data: existingBuckets } = await supabase.storage.listBuckets();
  const existingNames = new Set((existingBuckets ?? []).map((b) => b.name));

  for (const bucket of buckets) {
    if (!existingNames.has(bucket.name)) {
      const { error } = await supabase.storage.createBucket(bucket.name, {
        public: bucket.public,
        fileSizeLimit: bucket.fileSizeLimit,
      });
      if (error) {
        console.warn(`[db:seed] Could not create bucket ${bucket.name}: ${error.message}`);
      } else {
        console.log(`[db:seed] Created storage bucket: ${bucket.name}`);
      }
    }
  }
}

async function ensureDemoUser() {
  const supabase = getSupabaseAdmin();
  const db = getDb();

  const existingProfile = await db
    .select()
    .from(profiles)
    .where(eq(profiles.email, DEMO_EMAIL))
    .limit(1);

  if (existingProfile[0]) {
    return existingProfile[0];
  }

  const { data: listData } = await supabase.auth.admin.listUsers({ page: 1, perPage: 200 });
  const existingAuthUser = listData?.users.find(
    (u) => u.email?.toLowerCase() === DEMO_EMAIL.toLowerCase(),
  );

  let userId = existingAuthUser?.id;

  if (!userId) {
    const { data: created, error } = await supabase.auth.admin.createUser({
      email: DEMO_EMAIL,
      password: DEMO_PASSWORD,
      email_confirm: true,
      user_metadata: {
        username: DEMO_USERNAME,
        display_name: DEMO_DISPLAY_NAME,
      },
    });
    if (error || !created.user) {
      throw new Error(`Failed to create demo auth user: ${error?.message ?? 'unknown error'}`);
    }
    userId = created.user.id;
    console.log(`[db:seed] Created demo auth user: ${DEMO_EMAIL} (${userId})`);
  }

  const [upserted] = await db
    .insert(profiles)
    .values({
      id: userId,
      username: DEMO_USERNAME,
      displayName: DEMO_DISPLAY_NAME,
      email: DEMO_EMAIL,
      bio: 'Community architect for Aether HQ.',
      status: 'online',
      customStatus: 'Building real-time communities',
    })
    .onConflictDoUpdate({
      target: profiles.id,
      set: {
        displayName: DEMO_DISPLAY_NAME,
        updatedAt: new Date(),
      },
    })
    .returning();

  if (!upserted) {
    throw new Error('Failed to upsert demo profile');
  }
  return upserted;
}

async function ensureDemoServer(ownerId: string) {
  const db = getDb();
  const existing = await db
    .select()
    .from(servers)
    .where(eq(servers.ownerId, ownerId))
    .limit(1);

  if (existing[0]) {
    console.log(`[db:seed] Demo server already exists: ${existing[0].name}`);
    return;
  }

  const [server] = await db
    .insert(servers)
    .values({
      name: 'Aether HQ',
      description: 'Official starter community for testing channels, roles, and voice rooms.',
      ownerId,
      isPublic: true,
    })
    .returning();

  if (!server) {
    throw new Error('Failed to insert demo server');
  }

  const [everyoneRole] = await db
    .insert(roles)
    .values({
      serverId: server.id,
      name: '@everyone',
      color: '#94a3b8',
      position: 0,
      permissions: DEFAULT_MEMBER_PERMISSIONS,
      isDefault: true,
    })
    .returning();

  const [adminRole] = await db
    .insert(roles)
    .values({
      serverId: server.id,
      name: 'Founder',
      color: '#8b5cf6',
      position: 10,
      permissions: DEFAULT_MEMBER_PERMISSIONS | PERMISSIONS.ADMINISTRATOR,
      isHoisted: true,
      isMentionable: true,
    })
    .returning();

  const [member] = await db
    .insert(serverMembers)
    .values({
      serverId: server.id,
      userId: ownerId,
    })
    .returning();

  if (member && everyoneRole && adminRole) {
    await db.insert(serverMemberRoles).values([
      { memberId: member.id, roleId: everyoneRole.id },
      { memberId: member.id, roleId: adminRole.id },
    ]);
  }

  const [textCat] = await db
    .insert(channelCategories)
    .values({
      serverId: server.id,
      name: 'Text Channels',
      position: 0,
    })
    .returning();

  const [voiceCat] = await db
    .insert(channelCategories)
    .values({
      serverId: server.id,
      name: 'Voice Channels',
      position: 1,
    })
    .returning();

  const [generalChannel] = await db
    .insert(channels)
    .values([
      {
        serverId: server.id,
        categoryId: textCat?.id ?? null,
        name: 'general',
        topic: 'General discussion and real-time updates across Aether HQ',
        type: 'text',
        position: 0,
      },
      {
        serverId: server.id,
        categoryId: textCat?.id ?? null,
        name: 'announcements',
        topic: 'Release notes and platform milestones',
        type: 'announcement',
        position: 1,
      },
      {
        serverId: server.id,
        categoryId: voiceCat?.id ?? null,
        name: 'Lounge',
        topic: 'Drop in for voice or video calls',
        type: 'voice',
        position: 0,
      },
    ])
    .returning();

  if (generalChannel) {
    await db.insert(messages).values({
      channelId: generalChannel.id,
      authorId: ownerId,
      content:
        'Welcome to Aether HQ! Phase 2 database schema, RLS policies, and authentication are online.',
    });
  }

  console.log(`[db:seed] Seeded demo server "${server.name}" (${server.id})`);
}

async function main() {
  console.log('[db:seed] Starting idempotent seed...');
  await ensureStorageBuckets();
  const demoUser = await ensureDemoUser();
  await ensureDemoServer(demoUser.id);
  console.log('[db:seed] Seed completed successfully.');
}

main()
  .catch((err) => {
    console.error('[db:seed] Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDatabase();
  });
