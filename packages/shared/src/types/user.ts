import type { UserStatus } from '../schemas/auth.js';

export interface UserProfile {
  id: string;
  username: string;
  displayName: string;
  email: string;
  avatarUrl: string | null;
  bannerColor: string;
  bio: string | null;
  status: UserStatus;
  customStatus: string | null;
  lastSeenAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuthResponsePayload {
  user: UserProfile;
  emailConfirmationRequired: boolean;
  session: {
    accessToken: string;
    refreshToken: string;
    expiresAt: number | null;
  } | null;
}
