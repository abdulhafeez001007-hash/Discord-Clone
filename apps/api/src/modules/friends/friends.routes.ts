import { Router } from 'express';
import { friendRequestSchema } from '@aether/shared';
import { parseUuidParam } from '../../lib/params.js';
import { requireAuth } from '../../middleware/auth.js';
import {
  acceptFriendRequest,
  blockUser,
  listFriendships,
  removeFriendship,
  sendFriendRequest,
} from './friends.service.js';

export const friendsRouter = Router();
friendsRouter.use(requireAuth);

friendsRouter.get('/', async (req, res, next) => {
  try {
    const data = await listFriendships(req.authUser!.id);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

friendsRouter.post('/request', async (req, res, next) => {
  try {
    const input = friendRequestSchema.parse(req.body);
    const data = await sendFriendRequest(req.authUser!.id, input.username);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

friendsRouter.post('/:friendshipId/accept', async (req, res, next) => {
  try {
    const friendshipId = parseUuidParam(req.params.friendshipId, 'friendshipId');
    const data = await acceptFriendRequest(friendshipId, req.authUser!.id);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

friendsRouter.delete('/:friendshipId', async (req, res, next) => {
  try {
    const friendshipId = parseUuidParam(req.params.friendshipId, 'friendshipId');
    await removeFriendship(friendshipId, req.authUser!.id);
    res.status(200).json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

friendsRouter.post('/block/:userId', async (req, res, next) => {
  try {
    const targetUserId = parseUuidParam(req.params.userId, 'userId');
    await blockUser(req.authUser!.id, targetUserId);
    res.status(200).json({ success: true, data: { blocked: true } });
  } catch (err) {
    next(err);
  }
});
