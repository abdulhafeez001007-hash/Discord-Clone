import type { NextFunction, Request, Response } from 'express';
import type { UserProfile } from '@aether/shared';
import { AppError } from './error-handler.js';
import { getSupabaseAdmin } from '../lib/supabase.js';
import { ensureProfileForAuthUser } from '../modules/auth/auth.service.js';

export interface AuthenticatedUser {
  id: string;
  email: string;
  emailConfirmed: boolean;
  accessToken: string;
  profile: UserProfile;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser;
    }
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const [scheme, token] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) return null;
  return token.trim();
}

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      throw new AppError('Missing authorization bearer token', 401, 'UNAUTHORIZED');
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user) {
      throw new AppError('Invalid or expired session token', 401, 'INVALID_TOKEN');
    }

    const profile = await ensureProfileForAuthUser(data.user);

    req.authUser = {
      id: data.user.id,
      email: data.user.email ?? profile.email,
      emailConfirmed: Boolean(data.user.email_confirmed_at),
      accessToken: token,
      profile,
    };

    next();
  } catch (err) {
    next(err);
  }
}
