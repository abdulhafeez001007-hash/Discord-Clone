import { and, eq, isNull } from 'drizzle-orm';
import { AccessToken, TrackSource } from 'livekit-server-sdk';
import {
  PERMISSIONS,
  hasPermission,
  type CallTokenResponse,
  type JoinCallInput,
  type UpdateCallStateInput,
  type VoiceParticipantItem,
  type VoiceSessionSummary,
} from '@aether/shared';
import { env } from '../../config/env.js';
import { getDb } from '../../db/index.js';
import {
  directConversationMembers,
  profiles,
  voiceParticipants,
  voiceSessions,
} from '../../db/schema/index.js';
import { requireChannelPermission } from '../../lib/permissions.js';
import { AppError } from '../../middleware/error-handler.js';
import { emitCallParticipantsUpdate, emitIncomingCall } from '../../socket/bus.js';
import { requireConversationMember } from '../dms/dms.service.js';
import { createNotification } from '../notifications/notifications.service.js';

function assertLiveKitConfig() {
  if (!env.LIVEKIT_URL || !env.LIVEKIT_API_KEY || !env.LIVEKIT_API_SECRET) {
    throw new AppError(
      'Voice and video calling requires LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET configured on the backend server.',
      503,
      'LIVEKIT_NOT_CONFIGURED',
    );
  }
}

async function loadSessionSummary(
  session: typeof voiceSessions.$inferSelect,
): Promise<VoiceSessionSummary> {
  const db = getDb();
  const rows = await db
    .select({
      participant: voiceParticipants,
      user: {
        id: profiles.id,
        username: profiles.username,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
      },
    })
    .from(voiceParticipants)
    .innerJoin(profiles, eq(voiceParticipants.userId, profiles.id))
    .where(and(eq(voiceParticipants.sessionId, session.id), isNull(voiceParticipants.leftAt)));

  const participants: VoiceParticipantItem[] = rows.map(({ participant, user }) => ({
    id: participant.id,
    userId: participant.userId,
    isMuted: participant.isMuted,
    isCameraOn: participant.isCameraOn,
    isScreenSharing: participant.isScreenSharing,
    joinedAt: participant.joinedAt.toISOString(),
    user,
  }));

  return {
    id: session.id,
    roomName: session.roomName,
    channelId: session.channelId,
    conversationId: session.conversationId,
    isVideo: session.isVideo,
    status: session.status,
    startedAt: session.startedAt.toISOString(),
    participants,
  };
}

export async function getActiveCallForTarget(
  target: { channelId?: string; conversationId?: string },
  userId: string,
): Promise<VoiceSessionSummary | null> {
  if (target.channelId) {
    await requireChannelPermission(target.channelId, userId, PERMISSIONS.VIEW_CHANNEL);
  } else if (target.conversationId) {
    await requireConversationMember(target.conversationId, userId);
  } else {
    throw new AppError('Provide channelId or conversationId', 400, 'INVALID_TARGET');
  }

  const db = getDb();
  const [session] = await db
    .select()
    .from(voiceSessions)
    .where(
      and(
        eq(voiceSessions.status, 'active'),
        target.channelId
          ? eq(voiceSessions.channelId, target.channelId)
          : eq(voiceSessions.conversationId, target.conversationId!),
      ),
    )
    .limit(1);

  if (!session) return null;
  return loadSessionSummary(session);
}

export async function joinCall(
  userId: string,
  displayName: string,
  avatarUrl: string | null,
  input: JoinCallInput,
): Promise<CallTokenResponse> {
  assertLiveKitConfig();

  let canSpeak = true;
  let canVideo = true;
  let canScreenShare = true;
  let serverIdForEvent: string | null = null;

  if (input.channelId) {
    const access = await requireChannelPermission(
      input.channelId,
      userId,
      PERMISSIONS.CONNECT_VOICE,
    );
    canSpeak = hasPermission(access.channelPermissions, PERMISSIONS.SPEAK_VOICE);
    canVideo = hasPermission(access.channelPermissions, PERMISSIONS.VIDEO_VOICE);
    canScreenShare = hasPermission(access.channelPermissions, PERMISSIONS.SCREEN_SHARE);
    serverIdForEvent = access.channel.serverId;
  } else if (input.conversationId) {
    await requireConversationMember(input.conversationId, userId);
  }

  const db = getDb();
  const roomName = input.channelId
    ? `aether-ch-${input.channelId}`
    : `aether-dm-${input.conversationId}`;

  let [session] = await db
    .select()
    .from(voiceSessions)
    .where(
      and(
        eq(voiceSessions.status, 'active'),
        input.channelId
          ? eq(voiceSessions.channelId, input.channelId)
          : eq(voiceSessions.conversationId, input.conversationId!),
      ),
    )
    .limit(1);

  const isNewSession = !session;
  if (!session) {
    const [created] = await db
      .insert(voiceSessions)
      .values({
        roomName,
        channelId: input.channelId ?? null,
        conversationId: input.conversationId ?? null,
        initiatedBy: userId,
        isVideo: input.isVideo ?? false,
        status: 'active',
      })
      .returning();
    session = created;
  }

  if (!session) {
    throw new AppError('Failed to start voice session', 500, 'CALL_SESSION_FAILED');
  }

  // Mark any previous unclosed participation for this user in this session as active or insert new
  const [existingParticipant] = await db
    .select()
    .from(voiceParticipants)
    .where(
      and(
        eq(voiceParticipants.sessionId, session.id),
        eq(voiceParticipants.userId, userId),
        isNull(voiceParticipants.leftAt),
      ),
    )
    .limit(1);

  if (!existingParticipant) {
    await db.insert(voiceParticipants).values({
      sessionId: session.id,
      userId,
      isMuted: !canSpeak,
      isCameraOn: Boolean(input.isVideo && canVideo),
      isScreenSharing: false,
    });
  }

  const at = new AccessToken(env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET, {
    identity: userId,
    name: displayName,
    ttl: '2h',
  });

  const publishSources: TrackSource[] = [];
  if (canSpeak) publishSources.push(TrackSource.MICROPHONE);
  if (canVideo) publishSources.push(TrackSource.CAMERA);
  if (canScreenShare) {
    publishSources.push(TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO);
  }

  at.addGrant({
    roomJoin: true,
    room: roomName,
    canSubscribe: true,
    canPublish: publishSources.length > 0,
    canPublishSources: publishSources,
    canPublishData: true,
  });

  const token = await at.toJwt();

  if (serverIdForEvent) {
    emitCallParticipantsUpdate(`server:${serverIdForEvent}`, {
      sessionId: session.id,
      channelId: session.channelId,
      conversationId: null,
    });
  } else if (input.conversationId) {
    emitCallParticipantsUpdate(`dm:${input.conversationId}`, {
      sessionId: session.id,
      channelId: null,
      conversationId: input.conversationId,
    });

    if (isNewSession) {
      const members = await db
        .select({ userId: directConversationMembers.userId })
        .from(directConversationMembers)
        .where(eq(directConversationMembers.conversationId, input.conversationId));

      const targets = members.map((m) => m.userId).filter((id) => id !== userId);
      emitIncomingCall(targets, {
        sessionId: session.id,
        roomName,
        conversationId: input.conversationId,
        channelId: null,
        isVideo: session.isVideo,
        caller: { id: userId, displayName, avatarUrl },
      });

      for (const uid of targets) {
        void createNotification({
          userId: uid,
          actorId: userId,
          type: 'incoming_call',
          title: `${displayName} started a ${session.isVideo ? 'video' : 'voice'} call`,
          body: 'Click to join the call.',
          metadata: { conversationId: input.conversationId, sessionId: session.id },
        });
      }
    }
  }

  return {
    sessionId: session.id,
    roomName,
    token,
    livekitUrl: env.LIVEKIT_URL,
    isVideo: session.isVideo,
    channelId: session.channelId,
    conversationId: session.conversationId,
  };
}

export async function updateCallParticipantState(
  sessionId: string,
  userId: string,
  input: UpdateCallStateInput,
): Promise<void> {
  const db = getDb();
  const [session] = await db
    .select()
    .from(voiceSessions)
    .where(eq(voiceSessions.id, sessionId))
    .limit(1);

  if (!session) {
    throw new AppError('Call session not found', 404, 'SESSION_NOT_FOUND');
  }

  await db
    .update(voiceParticipants)
    .set({
      ...(input.isMuted !== undefined ? { isMuted: input.isMuted } : {}),
      ...(input.isCameraOn !== undefined ? { isCameraOn: input.isCameraOn } : {}),
      ...(input.isScreenSharing !== undefined ? { isScreenSharing: input.isScreenSharing } : {}),
    })
    .where(
      and(
        eq(voiceParticipants.sessionId, sessionId),
        eq(voiceParticipants.userId, userId),
        isNull(voiceParticipants.leftAt),
      ),
    );

  if (session.conversationId) {
    emitCallParticipantsUpdate(`dm:${session.conversationId}`, {
      sessionId: session.id,
      channelId: null,
      conversationId: session.conversationId,
    });
  }
}

export async function leaveCall(sessionId: string, userId: string): Promise<void> {
  const db = getDb();
  const [session] = await db
    .select()
    .from(voiceSessions)
    .where(eq(voiceSessions.id, sessionId))
    .limit(1);

  if (!session) return;

  await db
    .update(voiceParticipants)
    .set({ leftAt: new Date() })
    .where(
      and(
        eq(voiceParticipants.sessionId, sessionId),
        eq(voiceParticipants.userId, userId),
        isNull(voiceParticipants.leftAt),
      ),
    );

  const remaining = await db
    .select({ id: voiceParticipants.id })
    .from(voiceParticipants)
    .where(and(eq(voiceParticipants.sessionId, sessionId), isNull(voiceParticipants.leftAt)));

  if (remaining.length === 0) {
    await db
      .update(voiceSessions)
      .set({ status: 'ended', endedAt: new Date() })
      .where(eq(voiceSessions.id, sessionId));
  }

  if (session.conversationId) {
    emitCallParticipantsUpdate(`dm:${session.conversationId}`, {
      sessionId: session.id,
      channelId: null,
      conversationId: session.conversationId,
    });
  }
}
