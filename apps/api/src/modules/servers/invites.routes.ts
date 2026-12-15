import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { AppError } from '../../middleware/error-handler.js';
import { acceptInvite, getInvitePreview } from './servers.service.js';

export const invitesRouter = Router();

invitesRouter.get('/:code', async (req, res, next) => {
  try {
    const code = Array.isArray(req.params.code) ? req.params.code[0]?.trim() : req.params.code?.trim();
    if (!code || code.length > 32) {
      throw new AppError('Invalid invite code', 400, 'INVALID_INVITE_CODE');
    }
    const data = await getInvitePreview(code);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

invitesRouter.post('/:code/join', requireAuth, async (req, res, next) => {
  try {
    const code = Array.isArray(req.params.code) ? req.params.code[0]?.trim() : req.params.code?.trim();
    if (!code || code.length > 32) {
      throw new AppError('Invalid invite code', 400, 'INVALID_INVITE_CODE');
    }
    const data = await acceptInvite(code, req.authUser!.id);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});
