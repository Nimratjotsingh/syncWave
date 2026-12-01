import type { Request, Response } from '../types/http';
import { authId } from '../middleware/auth';
import { notificationService } from '../services/notification.service';
import { User } from '../models/User';

export const notificationController = {
  async list(req: Request, res: Response) {
    const cursor = req.query.cursor ? new Date(String(req.query.cursor)) : undefined;
    const data = await notificationService.list(authId(req), {
      cursor: cursor && !Number.isNaN(cursor.getTime()) ? cursor : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    res.json({ success: true, data });
  },

  async unread(req: Request, res: Response) {
    res.json({ success: true, data: { count: await notificationService.unreadCount(authId(req)) } });
  },

  async markRead(req: Request, res: Response) {
    res.json({ success: true, data: await notificationService.markRead(authId(req), req.params.id) });
  },

  async markAllRead(req: Request, res: Response) {
    res.json({ success: true, data: await notificationService.markAllRead(authId(req)) });
  },

  async remove(req: Request, res: Response) {
    res.json({ success: true, data: await notificationService.remove(authId(req), req.params.id) });
  },

  /** Stores an Expo push token for background notifications. */
  async registerDevice(req: Request, res: Response) {
    const token = String(req.body.token ?? '');
    if (!token) {
      res.status(400).json({ success: false, error: { code: 'BAD_REQUEST', message: 'token required' } });
      return;
    }
    await User.updateOne(
      { _id: authId(req) },
      { $addToSet: { pushTokens: token } },
    );
    res.status(201).json({ success: true, data: { registered: true } });
  },
};
