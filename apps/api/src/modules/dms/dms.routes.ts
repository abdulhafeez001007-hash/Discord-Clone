import { Router } from 'express';
import {
  createDmSchema,
  createGroupDmSchema,
  messageHistoryQuerySchema,
  sendMessageSchema,
} from '@aether/shared';
import { parseUuidParam } from '../../lib/params.js';
import { requireAuth } from '../../middleware/auth.js';
import {
  createGroupDm,
  getOrCreateDm,
  leaveGroupDm,
  listDmMessages,
  listUserConversations,
  markDmRead,
  sendDmMessage,
} from './dms.service.js';

export const dmsRouter = Router();
dmsRouter.use(requireAuth);

dmsRouter.get('/', async (req, res, next) => {
  try {
    const data = await listUserConversations(req.authUser!.id);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

dmsRouter.post('/', async (req, res, next) => {
  try {
    const input = createDmSchema.parse(req.body);
    const data = await getOrCreateDm(req.authUser!.id, input.recipientId);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

dmsRouter.post('/group', async (req, res, next) => {
  try {
    const input = createGroupDmSchema.parse(req.body);
    const data = await createGroupDm(req.authUser!.id, input);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

dmsRouter.get('/:conversationId/messages', async (req, res, next) => {
  try {
    const conversationId = parseUuidParam(req.params.conversationId, 'conversationId');
    const query = messageHistoryQuerySchema.parse(req.query);
    const data = await listDmMessages(conversationId, req.authUser!.id, query);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

dmsRouter.post('/:conversationId/messages', async (req, res, next) => {
  try {
    const conversationId = parseUuidParam(req.params.conversationId, 'conversationId');
    const input = sendMessageSchema.parse(req.body);
    const data = await sendDmMessage(conversationId, req.authUser!.id, input);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

dmsRouter.post('/:conversationId/read', async (req, res, next) => {
  try {
    const conversationId = parseUuidParam(req.params.conversationId, 'conversationId');
    await markDmRead(conversationId, req.authUser!.id);
    res.status(200).json({ success: true, data: { marked: true } });
  } catch (err) {
    next(err);
  }
});

dmsRouter.post('/:conversationId/leave', async (req, res, next) => {
  try {
    const conversationId = parseUuidParam(req.params.conversationId, 'conversationId');
    await leaveGroupDm(conversationId, req.authUser!.id);
    res.status(200).json({ success: true, data: { left: true } });
  } catch (err) {
    next(err);
  }
});
