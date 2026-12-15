import { Router } from 'express';
import {
  PERMISSIONS,
  banMemberSchema,
  createInviteSchema,
  createServerSchema,
  updateNicknameSchema,
  updateServerSchema,
} from '@aether/shared';
import { parseUuidParam } from '../../lib/params.js';
import { requireServerPermission } from '../../lib/permissions.js';
import { imageUpload, uploadPublicImage } from '../../lib/storage.js';
import { requireAuth } from '../../middleware/auth.js';
import { AppError } from '../../middleware/error-handler.js';
import {
  banServerMember,
  createServer,
  createServerInvite,
  deleteServer,
  getServerDetail,
  joinPublicServer,
  kickServerMember,
  leaveServer,
  listPublicServers,
  listServerBans,
  listServerInvites,
  listServerMembers,
  listUserServers,
  revokeServerInvite,
  unbanServerMember,
  updateMyNickname,
  updateServer,
} from './servers.service.js';

export const serversRouter = Router();

serversRouter.use(requireAuth);

serversRouter.get('/', async (req, res, next) => {
  try {
    const data = await listUserServers(req.authUser!.id);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

serversRouter.get('/discover', async (req, res, next) => {
  try {
    const data = await listPublicServers(req.authUser!.id);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

serversRouter.post('/', async (req, res, next) => {
  try {
    const input = createServerSchema.parse(req.body);
    const data = await createServer(req.authUser!.id, input);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

serversRouter.get('/:serverId', async (req, res, next) => {
  try {
    const serverId = parseUuidParam(req.params.serverId, 'serverId');
    const data = await getServerDetail(serverId, req.authUser!.id);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

serversRouter.patch('/:serverId', async (req, res, next) => {
  try {
    const serverId = parseUuidParam(req.params.serverId, 'serverId');
    const input = updateServerSchema.parse(req.body);
    const data = await updateServer(serverId, req.authUser!.id, input);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

serversRouter.post(
  '/:serverId/icon',
  imageUpload.single('icon'),
  async (req, res, next) => {
    try {
      const serverId = parseUuidParam(req.params.serverId, 'serverId');
      await requireServerPermission(serverId, req.authUser!.id, PERMISSIONS.MANAGE_SERVER);

      if (!req.file) {
        throw new AppError('Please attach an image file in the "icon" field', 400, 'NO_FILE');
      }

      const uploaded = await uploadPublicImage({
        bucket: 'server-icons',
        folder: serverId,
        buffer: req.file.buffer,
        declaredMimeType: req.file.mimetype,
      });

      const data = await updateServer(serverId, req.authUser!.id, {
        iconUrl: uploaded.publicUrl,
      });

      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
);

serversRouter.delete('/:serverId', async (req, res, next) => {
  try {
    const serverId = parseUuidParam(req.params.serverId, 'serverId');
    await deleteServer(serverId, req.authUser!.id);
    res.status(200).json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

serversRouter.post('/:serverId/join', async (req, res, next) => {
  try {
    const serverId = parseUuidParam(req.params.serverId, 'serverId');
    const data = await joinPublicServer(serverId, req.authUser!.id);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

serversRouter.post('/:serverId/leave', async (req, res, next) => {
  try {
    const serverId = parseUuidParam(req.params.serverId, 'serverId');
    await leaveServer(serverId, req.authUser!.id);
    res.status(200).json({ success: true, data: { left: true } });
  } catch (err) {
    next(err);
  }
});

// Members
serversRouter.get('/:serverId/members', async (req, res, next) => {
  try {
    const serverId = parseUuidParam(req.params.serverId, 'serverId');
    const data = await listServerMembers(serverId, req.authUser!.id);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

serversRouter.patch('/:serverId/members/me', async (req, res, next) => {
  try {
    const serverId = parseUuidParam(req.params.serverId, 'serverId');
    const input = updateNicknameSchema.parse(req.body);
    const data = await updateMyNickname(serverId, req.authUser!.id, input.nickname);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

serversRouter.delete('/:serverId/members/:userId', async (req, res, next) => {
  try {
    const serverId = parseUuidParam(req.params.serverId, 'serverId');
    const targetUserId = parseUuidParam(req.params.userId, 'userId');
    await kickServerMember(serverId, req.authUser!.id, targetUserId);
    res.status(200).json({ success: true, data: { kicked: true } });
  } catch (err) {
    next(err);
  }
});

// Bans
serversRouter.get('/:serverId/bans', async (req, res, next) => {
  try {
    const serverId = parseUuidParam(req.params.serverId, 'serverId');
    const data = await listServerBans(serverId, req.authUser!.id);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

serversRouter.post('/:serverId/bans/:userId', async (req, res, next) => {
  try {
    const serverId = parseUuidParam(req.params.serverId, 'serverId');
    const targetUserId = parseUuidParam(req.params.userId, 'userId');
    const input = banMemberSchema.parse(req.body ?? {});
    await banServerMember(serverId, req.authUser!.id, targetUserId, input);
    res.status(200).json({ success: true, data: { banned: true } });
  } catch (err) {
    next(err);
  }
});

serversRouter.delete('/:serverId/bans/:userId', async (req, res, next) => {
  try {
    const serverId = parseUuidParam(req.params.serverId, 'serverId');
    const targetUserId = parseUuidParam(req.params.userId, 'userId');
    await unbanServerMember(serverId, req.authUser!.id, targetUserId);
    res.status(200).json({ success: true, data: { unbanned: true } });
  } catch (err) {
    next(err);
  }
});

// Invites
serversRouter.get('/:serverId/invites', async (req, res, next) => {
  try {
    const serverId = parseUuidParam(req.params.serverId, 'serverId');
    const data = await listServerInvites(serverId, req.authUser!.id);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

serversRouter.post('/:serverId/invites', async (req, res, next) => {
  try {
    const serverId = parseUuidParam(req.params.serverId, 'serverId');
    const input = createInviteSchema.parse(req.body ?? {});
    const data = await createServerInvite(serverId, req.authUser!.id, input);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

serversRouter.delete('/:serverId/invites/:inviteId', async (req, res, next) => {
  try {
    const serverId = parseUuidParam(req.params.serverId, 'serverId');
    const inviteId = parseUuidParam(req.params.inviteId, 'inviteId');
    await revokeServerInvite(serverId, inviteId, req.authUser!.id);
    res.status(200).json({ success: true, data: { revoked: true } });
  } catch (err) {
    next(err);
  }
});
