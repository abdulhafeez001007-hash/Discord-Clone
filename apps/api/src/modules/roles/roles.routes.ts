import { Router } from 'express';
import {
  assignMemberRolesSchema,
  createRoleSchema,
  updateRoleSchema,
} from '@aether/shared';
import { parseUuidParam } from '../../lib/params.js';
import { requireAuth } from '../../middleware/auth.js';
import {
  assignMemberRoles,
  createRole,
  deleteRole,
  listServerRoles,
  updateRole,
} from './roles.service.js';

export const rolesRouter = Router({ mergeParams: true });
rolesRouter.use(requireAuth);

rolesRouter.get('/roles', async (req, res, next) => {
  try {
    const { serverId: rawServerId } = req.params as { serverId?: string };
    const serverId = parseUuidParam(rawServerId, 'serverId');
    const data = await listServerRoles(serverId, req.authUser!.id);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

rolesRouter.post('/roles', async (req, res, next) => {
  try {
    const { serverId: rawServerId } = req.params as { serverId?: string };
    const serverId = parseUuidParam(rawServerId, 'serverId');
    const input = createRoleSchema.parse(req.body);
    const data = await createRole(serverId, req.authUser!.id, input);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

rolesRouter.patch('/roles/:roleId', async (req, res, next) => {
  try {
    const { serverId: rawServerId, roleId: rawRoleId } = req.params as {
      serverId?: string;
      roleId?: string;
    };
    const serverId = parseUuidParam(rawServerId, 'serverId');
    const roleId = parseUuidParam(rawRoleId, 'roleId');
    const input = updateRoleSchema.parse(req.body);
    const data = await updateRole(serverId, roleId, req.authUser!.id, input);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

rolesRouter.delete('/roles/:roleId', async (req, res, next) => {
  try {
    const { serverId: rawServerId, roleId: rawRoleId } = req.params as {
      serverId?: string;
      roleId?: string;
    };
    const serverId = parseUuidParam(rawServerId, 'serverId');
    const roleId = parseUuidParam(rawRoleId, 'roleId');
    await deleteRole(serverId, roleId, req.authUser!.id);
    res.status(200).json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

rolesRouter.put('/members/:userId/roles', async (req, res, next) => {
  try {
    const { serverId: rawServerId, userId: rawUserId } = req.params as {
      serverId?: string;
      userId?: string;
    };
    const serverId = parseUuidParam(rawServerId, 'serverId');
    const targetUserId = parseUuidParam(rawUserId, 'userId');
    const input = assignMemberRolesSchema.parse(req.body);
    const data = await assignMemberRoles(serverId, req.authUser!.id, targetUserId, input);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});
