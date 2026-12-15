import { z } from 'zod';

export const joinCallSchema = z
  .object({
    channelId: z.string().uuid().optional(),
    conversationId: z.string().uuid().optional(),
    isVideo: z.boolean().optional().default(false),
  })
  .refine((val) => Boolean(val.channelId) !== Boolean(val.conversationId), {
    message: 'Provide either channelId or conversationId',
  });

export type JoinCallInput = z.infer<typeof joinCallSchema>;

export const updateCallStateSchema = z.object({
  isMuted: z.boolean().optional(),
  isCameraOn: z.boolean().optional(),
  isScreenSharing: z.boolean().optional(),
});

export type UpdateCallStateInput = z.infer<typeof updateCallStateSchema>;

export interface VoiceParticipantItem {
  id: string;
  userId: string;
  isMuted: boolean;
  isCameraOn: boolean;
  isScreenSharing: boolean;
  joinedAt: string;
  user: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string | null;
  };
}

export interface VoiceSessionSummary {
  id: string;
  roomName: string;
  channelId: string | null;
  conversationId: string | null;
  isVideo: boolean;
  status: 'active' | 'ended';
  startedAt: string;
  participants: VoiceParticipantItem[];
}

export interface CallTokenResponse {
  sessionId: string;
  roomName: string;
  token: string;
  livekitUrl: string;
  isVideo: boolean;
  channelId: string | null;
  conversationId: string | null;
}
