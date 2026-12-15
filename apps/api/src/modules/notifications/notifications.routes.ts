import { Router } from 'express';
import { parseUuidParam } from '../../lib/params.js';
import { requireAuth } from '../../middleware/auth.js';
import {
  listUserNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from './notifications.service.js';

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

notificationsRouter.get('/', async (req, res, next) => {
  try {
    const data = await listUserNotifications(req.authUser!.id);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.post('/read-all', async (req, res, next) => {
  try {
    await markAllNotificationsRead(req.authUser!.id);
    res.status(200).json({ success: true, data: { updated: true } });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.post('/:notificationId/read', async (req, res, next) => {
  try {
    const notificationId = parseUuidParam(req.params.notificationId, 'notificationId');
    await markNotificationRead(notificationId, req.authUser!.id);
    res.status(200).json({ success: true, data: { updated: true } });
  } catch (err) {
    next(err);
  }
});
