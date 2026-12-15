import { Router } from 'express';
import {
  editMessageSchema,
  markReadSchema,
  messageHistoryQuerySchema,
  searchMessagesQuerySchema,
  sendMessageSchema,
  toggleReactionSchema,
} from '@aether/shared';
import { parseUuidParam } from '../../lib/params.js';
import { attachmentUpload, uploadAttachmentFile } from '../../lib/storage.js';
import { requireAuth } from '../../middleware/auth.js';
import { AppError } from '../../middleware/error-handler.js';
import {
  deleteChannelMessage,
  editChannelMessage,
  getAuthorizedAttachmentUrl,
  getServerUnreadCounts,
  listChannelMessages,
  listPinnedChannelMessages,
  markChannelRead,
  searchServerMessages,
  sendChannelMessage,
  toggleMessageReaction,
  togglePinMessage,
} from './messages.service.js';

export const messagesRouter = Router();

messagesRouter.get('/channels/:channelId/messages', requireAuth, async (req, res, next) => {
  try {
    const channelId = parseUuidParam(req.params.channelId, 'channelId');
    const query = messageHistoryQuerySchema.parse(req.query);
    const data = await listChannelMessages(channelId, req.authUser!.id, query);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

messagesRouter.get('/channels/:channelId/messages/pinned', requireAuth, async (req, res, next) => {
  try {
    const channelId = parseUuidParam(req.params.channelId, 'channelId');
    const data = await listPinnedChannelMessages(channelId, req.authUser!.id);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

messagesRouter.post('/channels/:channelId/messages', requireAuth, async (req, res, next) => {
  try {
    const channelId = parseUuidParam(req.params.channelId, 'channelId');
    const input = sendMessageSchema.parse(req.body);
    const data = await sendChannelMessage(channelId, req.authUser!.id, input);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

messagesRouter.post('/channels/:channelId/read', requireAuth, async (req, res, next) => {
  try {
    const channelId = parseUuidParam(req.params.channelId, 'channelId');
    const input = markReadSchema.parse(req.body ?? {});
    await markChannelRead(channelId, req.authUser!.id, input.lastReadMessageId);
    res.status(200).json({ success: true, data: { marked: true } });
  } catch (err) {
    next(err);
  }
});

messagesRouter.patch('/messages/:messageId', requireAuth, async (req, res, next) => {
  try {
    const messageId = parseUuidParam(req.params.messageId, 'messageId');
    const input = editMessageSchema.parse(req.body);
    const data = await editChannelMessage(messageId, req.authUser!.id, input);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

messagesRouter.delete('/messages/:messageId', requireAuth, async (req, res, next) => {
  try {
    const messageId = parseUuidParam(req.params.messageId, 'messageId');
    await deleteChannelMessage(messageId, req.authUser!.id);
    res.status(200).json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

messagesRouter.post('/messages/:messageId/pin', requireAuth, async (req, res, next) => {
  try {
    const messageId = parseUuidParam(req.params.messageId, 'messageId');
    const data = await togglePinMessage(messageId, req.authUser!.id);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

messagesRouter.get('/servers/:serverId/unread', requireAuth, async (req, res, next) => {
  try {
    const serverId = parseUuidParam(req.params.serverId, 'serverId');
    const data = await getServerUnreadCounts(serverId, req.authUser!.id);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

messagesRouter.get('/servers/:serverId/messages/search', requireAuth, async (req, res, next) => {
  try {
    const serverId = parseUuidParam(req.params.serverId, 'serverId');
    const query = searchMessagesQuerySchema.parse(req.query);
    const data = await searchServerMessages(serverId, req.authUser!.id, query);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

messagesRouter.post('/messages/:messageId/reactions', requireAuth, async (req, res, next) => {
  try {
    const messageId = parseUuidParam(req.params.messageId, 'messageId');
    const input = toggleReactionSchema.parse(req.body);
    const data = await toggleMessageReaction(messageId, req.authUser!.id, input.emoji);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

messagesRouter.post(
  '/attachments/upload',
  requireAuth,
  attachmentUpload.single('file'),
  async (req, res, next) => {
    try {
      if (!req.file) {
        throw new AppError('Please attach a file in the "file" field', 400, 'NO_FILE');
      }
      const data = await uploadAttachmentFile({
        userId: req.authUser!.id,
        originalName: req.file.originalname,
        mimeType: req.file.mimetype,
        buffer: req.file.buffer,
      });
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
);

messagesRouter.get('/attachments/:attachmentId', requireAuth, async (req, res, next) => {
  try {
    const attachmentId = parseUuidParam(req.params.attachmentId, 'attachmentId');
    const signedUrl = await getAuthorizedAttachmentUrl(attachmentId, req.authUser!.id);
    res.redirect(302, signedUrl);
  } catch (err) {
    next(err);
  }
});
