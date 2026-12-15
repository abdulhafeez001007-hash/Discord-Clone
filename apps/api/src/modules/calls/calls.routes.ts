import { Router } from 'express';
import { joinCallSchema, updateCallStateSchema } from '@aether/shared';
import { parseUuidParam } from '../../lib/params.js';
import { requireAuth } from '../../middleware/auth.js';
import {
  getActiveCallForTarget,
  joinCall,
  leaveCall,
  updateCallParticipantState,
} from './calls.service.js';

export const callsRouter = Router();
callsRouter.use(requireAuth);

callsRouter.get('/active', async (req, res, next) => {
  try {
    const channelId =
      typeof req.query.channelId === 'string'
        ? parseUuidParam(req.query.channelId, 'channelId')
        : undefined;
    const conversationId =
      typeof req.query.conversationId === 'string'
        ? parseUuidParam(req.query.conversationId, 'conversationId')
        : undefined;

    const data = await getActiveCallForTarget({ channelId, conversationId }, req.authUser!.id);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

callsRouter.post('/token', async (req, res, next) => {
  try {
    const input = joinCallSchema.parse(req.body);
    const data = await joinCall(
      req.authUser!.id,
      req.authUser!.profile.displayName,
      req.authUser!.profile.avatarUrl,
      input,
    );
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

callsRouter.patch('/:sessionId/state', async (req, res, next) => {
  try {
    const sessionId = parseUuidParam(req.params.sessionId, 'sessionId');
    const input = updateCallStateSchema.parse(req.body);
    await updateCallParticipantState(sessionId, req.authUser!.id, input);
    res.status(200).json({ success: true, data: { updated: true } });
  } catch (err) {
    next(err);
  }
});

callsRouter.post('/:sessionId/leave', async (req, res, next) => {
  try {
    const sessionId = parseUuidParam(req.params.sessionId, 'sessionId');
    await leaveCall(sessionId, req.authUser!.id);
    res.status(200).json({ success: true, data: { left: true } });
  } catch (err) {
    next(err);
  }
});
