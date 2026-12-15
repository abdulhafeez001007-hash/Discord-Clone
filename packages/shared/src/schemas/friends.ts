import { z } from 'zod';
import type { UserStatus } from './auth.js';

export const friendRequestSchema = z.object({
  username: z.string().trim().min(1, 'Enter a username').max(64),
});

export type FriendRequestInput = z.infer<typeof friendRequestSchema>;

export interface FriendshipItem {
  id: string;
  status: 'pending' | 'accepted' | 'blocked';
  direction: 'incoming' | 'outgoing';
  createdAt: string;
  user: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string | null;
    status: UserStatus;
    customStatus: string | null;
  };
}
