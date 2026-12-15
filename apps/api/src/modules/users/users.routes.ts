import { Router } from 'express';
import { eq, ilike, ne, or } from 'drizzle-orm';
import type { ApiSuccessResponse } from '@aether/shared';
import { getDb } from '../../db/index.js';
import { profiles } from '../../db/schema/index.js';
import { parseUuidParam } from '../../lib/params.js';
import { requireAuth } from '../../middleware/auth.js';
import { AppError } from '../../middleware/error-handler.js';

export const usersRouter = Router();

usersRouter.use(requireAuth);

usersRouter.get('/search', async (req, res, next) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q.length < 2) {
      res.status(200).json({ success: true, data: [] });
      return;
    }

    const db = getDb();
    const pattern = `%${q}%`;
    const rows = await db
      .select({
        id: profiles.id,
        username: profiles.username,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
        status: profiles.status,
        customStatus: profiles.customStatus,
      })
      .from(profiles)
      .where(
        or(ilike(profiles.username, pattern), ilike(profiles.displayName, pattern)),
      )
      .limit(20);

    const filtered = rows.filter((row) => row.id !== req.authUser!.id);
    res.status(200).json({ success: true, data: filtered });
  } catch (err) {
    next(err);
  }
});

usersRouter.get('/:userId', async (req, res, next) => {
  try {
    const userId = parseUuidParam(req.params.userId, 'userId');
    const db = getDb();
    const [profile] = await db
      .select({
        id: profiles.id,
        username: profiles.username,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
        bannerColor: profiles.bannerColor,
        bio: profiles.bio,
        status: profiles.status,
        customStatus: profiles.customStatus,
        createdAt: profiles.createdAt,
      })
      .from(profiles)
      .where(eq(profiles.id, userId))
      .limit(1);

    if (!profile) {
      throw new AppError('User not found', 404, 'USER_NOT_FOUND');
    }

    const payload: ApiSuccessResponse<typeof profile> = {
      success: true,
      data: profile,
    };
    res.status(200).json(payload);
  } catch (err) {
    next(err);
  }
});
