import { Router } from 'express';
import {
  createCategorySchema,
  createChannelSchema,
  updateCategorySchema,
  updateChannelSchema,
  upsertChannelOverrideSchema,
} from '@aether/shared';
import { parseUuidParam } from '../../lib/params.js';
import { requireAuth } from '../../middleware/auth.js';
import {
  createCategory,
  createChannel,
  deleteCategory,
  deleteChannel,
  deleteChannelOverride,
  getChannelDetail,
  listServerChannels,
  updateCategory,
  updateChannel,
  upsertChannelOverride,
} from './channels.service.js';

export const serverChannelsRouter = Router({ mergeParams: true });
serverChannelsRouter.use(requireAuth);

// Categories scoped under /api/v1/servers/:serverId/categories
serverChannelsRouter.post('/categories', async (req, res, next) => {
  try {
    const { serverId: rawServerId } = req.params as { serverId?: string };
    const serverId = parseUuidParam(rawServerId, 'serverId');
    const input = createCategorySchema.parse(req.body);
    const data = await createCategory(serverId, req.authUser!.id, input);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

serverChannelsRouter.patch('/categories/:categoryId', async (req, res, next) => {
  try {
    const { serverId: rawServerId, categoryId: rawCategoryId } = req.params as {
      serverId?: string;
      categoryId?: string;
    };
    const serverId = parseUuidParam(rawServerId, 'serverId');
    const categoryId = parseUuidParam(rawCategoryId, 'categoryId');
    const input = updateCategorySchema.parse(req.body);
    const data = await updateCategory(serverId, categoryId, req.authUser!.id, input);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

serverChannelsRouter.delete('/categories/:categoryId', async (req, res, next) => {
  try {
    const { serverId: rawServerId, categoryId: rawCategoryId } = req.params as {
      serverId?: string;
      categoryId?: string;
    };
    const serverId = parseUuidParam(rawServerId, 'serverId');
    const categoryId = parseUuidParam(rawCategoryId, 'categoryId');
    await deleteCategory(serverId, categoryId, req.authUser!.id);
    res.status(200).json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

// Channels scoped under /api/v1/servers/:serverId/channels
serverChannelsRouter.get('/channels', async (req, res, next) => {
  try {
    const { serverId: rawServerId } = req.params as { serverId?: string };
    const serverId = parseUuidParam(rawServerId, 'serverId');
    const data = await listServerChannels(serverId, req.authUser!.id);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

serverChannelsRouter.post('/channels', async (req, res, next) => {
  try {
    const { serverId: rawServerId } = req.params as { serverId?: string };
    const serverId = parseUuidParam(rawServerId, 'serverId');
    const input = createChannelSchema.parse(req.body);
    const data = await createChannel(serverId, req.authUser!.id, input);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// Direct channel routes mounted at /api/v1/channels
export const channelsRouter = Router();
channelsRouter.use(requireAuth);

channelsRouter.get('/:channelId', async (req, res, next) => {
  try {
    const channelId = parseUuidParam(req.params.channelId, 'channelId');
    const data = await getChannelDetail(channelId, req.authUser!.id);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

channelsRouter.patch('/:channelId', async (req, res, next) => {
  try {
    const channelId = parseUuidParam(req.params.channelId, 'channelId');
    const input = updateChannelSchema.parse(req.body);
    const data = await updateChannel(channelId, req.authUser!.id, input);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

channelsRouter.delete('/:channelId', async (req, res, next) => {
  try {
    const channelId = parseUuidParam(req.params.channelId, 'channelId');
    await deleteChannel(channelId, req.authUser!.id);
    res.status(200).json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

channelsRouter.put('/:channelId/overrides', async (req, res, next) => {
  try {
    const channelId = parseUuidParam(req.params.channelId, 'channelId');
    const input = upsertChannelOverrideSchema.parse(req.body);
    const data = await upsertChannelOverride(channelId, req.authUser!.id, input);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

channelsRouter.delete('/:channelId/overrides/:overrideId', async (req, res, next) => {
  try {
    const channelId = parseUuidParam(req.params.channelId, 'channelId');
    const overrideId = parseUuidParam(req.params.overrideId, 'overrideId');
    await deleteChannelOverride(channelId, overrideId, req.authUser!.id);
    res.status(200).json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});
