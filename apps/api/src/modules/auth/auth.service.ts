import type { User } from '@supabase/supabase-js';
import { and, eq, ne } from 'drizzle-orm';
import type {
  AuthResponsePayload,
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
  UpdateProfileInput,
  UserProfile,
} from '@aether/shared';
import { env } from '../../config/env.js';
import { getDb } from '../../db/index.js';
import { profiles, serverMembers } from '../../db/schema/index.js';
import { createSupabaseAnonClient, getSupabaseAdmin } from '../../lib/supabase.js';
import { AppError } from '../../middleware/error-handler.js';
import { emitPresenceUpdate } from '../../socket/bus.js';

function mapProfile(row: typeof profiles.$inferSelect): UserProfile {
  return {
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    email: row.email,
    avatarUrl: row.avatarUrl,
    bannerColor: row.bannerColor,
    bio: row.bio,
    status: row.status,
    customStatus: row.customStatus,
    lastSeenAt: row.lastSeenAt ? row.lastSeenAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function buildFallbackUsername(user: User): string {
  const raw =
    typeof user.user_metadata?.username === 'string'
      ? user.user_metadata.username
      : (user.email?.split('@')[0] ?? 'user');
  const sanitized = raw.toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 20);
  const suffix = user.id.replace(/-/g, '').slice(0, 6);
  return sanitized.length >= 3 ? `${sanitized}_${suffix}` : `user_${suffix}`;
}

export async function ensureProfileForAuthUser(authUser: User): Promise<UserProfile> {
  const db = getDb();
  const existing = await db
    .select()
    .from(profiles)
    .where(eq(profiles.id, authUser.id))
    .limit(1);

  if (existing[0]) {
    return mapProfile(existing[0]);
  }

  const candidateUsername =
    typeof authUser.user_metadata?.username === 'string'
      ? authUser.user_metadata.username.toLowerCase().trim()
      : buildFallbackUsername(authUser);

  const usernameTaken = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(eq(profiles.username, candidateUsername))
    .limit(1);

  const finalUsername = usernameTaken[0] ? buildFallbackUsername(authUser) : candidateUsername;
  const displayName =
    typeof authUser.user_metadata?.display_name === 'string' &&
    authUser.user_metadata.display_name.trim().length > 0
      ? authUser.user_metadata.display_name.trim()
      : finalUsername;

  const [created] = await db
    .insert(profiles)
    .values({
      id: authUser.id,
      username: finalUsername,
      displayName,
      email: authUser.email ?? '',
      avatarUrl:
        typeof authUser.user_metadata?.avatar_url === 'string'
          ? authUser.user_metadata.avatar_url
          : null,
      status: 'online',
      lastSeenAt: new Date(),
    })
    .onConflictDoUpdate({
      target: profiles.id,
      set: {
        email: authUser.email ?? '',
        updatedAt: new Date(),
      },
    })
    .returning();

  if (!created) {
    throw new AppError('Failed to provision user profile', 500, 'PROFILE_PROVISION_FAILED');
  }

  return mapProfile(created);
}

export async function registerUser(input: RegisterInput): Promise<AuthResponsePayload> {
  const db = getDb();
  const normalizedUsername = input.username.toLowerCase().trim();
  const normalizedEmail = input.email.toLowerCase().trim();

  const existingUsername = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(eq(profiles.username, normalizedUsername))
    .limit(1);

  if (existingUsername[0]) {
    throw new AppError('That username is already taken', 409, 'USERNAME_TAKEN');
  }

  const existingEmail = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(eq(profiles.email, normalizedEmail))
    .limit(1);

  if (existingEmail[0]) {
    throw new AppError('An account with this email already exists', 409, 'EMAIL_TAKEN');
  }

  // Use Supabase Admin createUser with email_confirm: true so signups never hit
  // Supabase's built-in confirmation email rate limit and can sign in immediately.
  const supabaseAdmin = getSupabaseAdmin();
  const { data: createdData, error: createError } = await supabaseAdmin.auth.admin.createUser({
    email: normalizedEmail,
    password: input.password,
    email_confirm: true,
    user_metadata: {
      username: normalizedUsername,
      display_name: input.displayName.trim(),
    },
  });

  if (createError || !createdData.user) {
    const status = createError?.status ?? 400;
    throw new AppError(
      createError?.message ?? 'Registration failed',
      status,
      'REGISTRATION_FAILED',
    );
  }

  const profile = await ensureProfileForAuthUser(createdData.user);

  const supabaseAnon = createSupabaseAnonClient();
  const { data: sessionData, error: signInError } = await supabaseAnon.auth.signInWithPassword({
    email: normalizedEmail,
    password: input.password,
  });

  if (signInError || !sessionData.session) {
    return {
      user: profile,
      emailConfirmationRequired: false,
      session: null,
    };
  }

  return {
    user: profile,
    emailConfirmationRequired: false,
    session: {
      accessToken: sessionData.session.access_token,
      refreshToken: sessionData.session.refresh_token,
      expiresAt: sessionData.session.expires_at ?? null,
    },
  };
}

export async function loginUser(input: LoginInput): Promise<AuthResponsePayload> {
  const supabase = createSupabaseAnonClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: input.email.toLowerCase().trim(),
    password: input.password,
  });

  if (error || !data.user || !data.session) {
    throw new AppError(
      error?.message ?? 'Invalid email or password',
      401,
      'INVALID_CREDENTIALS',
    );
  }

  const profile = await ensureProfileForAuthUser(data.user);
  const db = getDb();
  const [updated] = await db
    .update(profiles)
    .set({
      status: profile.status === 'offline' ? 'online' : profile.status,
      lastSeenAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(profiles.id, data.user.id))
    .returning();

  return {
    user: updated ? mapProfile(updated) : profile,
    emailConfirmationRequired: false,
    session: {
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      expiresAt: data.session.expires_at ?? null,
    },
  };
}

export async function logoutUser(userId: string): Promise<void> {
  const db = getDb();
  await db
    .update(profiles)
    .set({
      status: 'offline',
      lastSeenAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(profiles.id, userId));
}

export async function refreshUserSession(refreshToken: string): Promise<AuthResponsePayload> {
  const supabase = createSupabaseAnonClient();
  const { data, error } = await supabase.auth.refreshSession({ refresh_token: refreshToken });

  if (error || !data.user || !data.session) {
    throw new AppError('Session expired. Please sign in again.', 401, 'REFRESH_FAILED');
  }

  const profile = await ensureProfileForAuthUser(data.user);

  return {
    user: profile,
    emailConfirmationRequired: false,
    session: {
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      expiresAt: data.session.expires_at ?? null,
    },
  };
}

export async function sendPasswordResetEmail(
  input: ForgotPasswordInput,
): Promise<{ message: string; devResetUrl?: string }> {
  const email = input.email.toLowerCase().trim();
  const redirectTo = `${env.APP_URL}/auth/callback?next=/reset-password`;
  const supabase = createSupabaseAnonClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });

  if (!error) {
    return {
      message: 'If an account matches that email, a password reset link has been sent.',
    };
  }

  // In non-production, if Supabase's built-in email rate limit is exceeded, generate a
  // direct recovery link via the Admin API so local testing is never blocked.
  if (env.NODE_ENV !== 'production') {
    const supabaseAdmin = getSupabaseAdmin();
    const { data: linkData, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({
      type: 'recovery',
      email,
      options: { redirectTo },
    });

    if (!linkErr && linkData?.properties?.action_link) {
      return {
        message: 'Supabase email rate limit reached in dev. Use the direct recovery link below:',
        devResetUrl: linkData.properties.action_link,
      };
    }
  }

  throw new AppError(error.message, 400, 'RESET_EMAIL_FAILED');
}

export async function resetUserPassword(userId: string, input: ResetPasswordInput): Promise<void> {
  const supabaseAdmin = getSupabaseAdmin();
  const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, {
    password: input.password,
  });

  if (error) {
    throw new AppError(error.message, 400, 'PASSWORD_RESET_FAILED');
  }
}

export async function updateUserProfile(
  userId: string,
  input: UpdateProfileInput,
): Promise<UserProfile> {
  const db = getDb();

  if (input.username !== undefined) {
    const normalized = input.username.toLowerCase().trim();
    const conflict = await db
      .select({ id: profiles.id })
      .from(profiles)
      .where(and(eq(profiles.username, normalized), ne(profiles.id, userId)))
      .limit(1);

    if (conflict[0]) {
      throw new AppError('That username is already taken', 409, 'USERNAME_TAKEN');
    }
  }

  const updateFields: Partial<typeof profiles.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (input.displayName !== undefined) updateFields.displayName = input.displayName.trim();
  if (input.username !== undefined) updateFields.username = input.username.toLowerCase().trim();
  if (input.bio !== undefined) updateFields.bio = input.bio;
  if (input.customStatus !== undefined) updateFields.customStatus = input.customStatus;
  if (input.status !== undefined) updateFields.status = input.status;
  if (input.bannerColor !== undefined) updateFields.bannerColor = input.bannerColor;
  if (input.avatarUrl !== undefined) updateFields.avatarUrl = input.avatarUrl;

  const [updated] = await db
    .update(profiles)
    .set(updateFields)
    .where(eq(profiles.id, userId))
    .returning();

  if (!updated) {
    throw new AppError('Profile not found', 404, 'PROFILE_NOT_FOUND');
  }

  if (input.status !== undefined || input.customStatus !== undefined) {
    const memberships = await db
      .select({ serverId: serverMembers.serverId })
      .from(serverMembers)
      .where(eq(serverMembers.userId, userId));
    emitPresenceUpdate(
      memberships.map((m) => m.serverId),
      {
        userId,
        status: updated.status,
        customStatus: updated.customStatus,
      },
    );
  }

  return mapProfile(updated);
}
