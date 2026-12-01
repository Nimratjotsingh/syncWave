import { Types } from 'mongoose';
import { Notification, type NotificationType } from '../models/Notification';
import { User } from '../models/User';
import { forbidden, notFound } from '../utils/errors';
import { emitToUser } from '../sockets/emitter';
import { env } from '../config/env';
import { logger } from '../config/logger';

const preferenceKey: Record<NotificationType, string | null> = {
  message: 'messages',
  friend_request: 'friendRequests',
  friend_accepted: 'friendRequests',
  room_invite: 'roomInvites',
  room_activity: 'roomActivity',
  system: null,
};

export function notificationDto(n: {
  _id: unknown;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  isRead: boolean;
  createdAt: Date;
}) {
  return {
    id: String(n._id),
    type: n.type,
    title: n.title,
    body: n.body,
    data: n.data ?? {},
    isRead: n.isRead,
    createdAt: new Date(n.createdAt).toISOString(),
  };
}

/**
 * Push delivery hook. The mobile app uses Expo push; tokens are optional, so a
 * missing push service never blocks in-app notifications. Set EXPO_PUSH_ENABLED
 * and provide device tokens from the client to activate.
 */
async function deliverPush(userId: string, title: string, body: string, data: Record<string, unknown>) {
  if (!env.isProd) return;
  const user = await User.findById(userId).select('pushTokens').lean().catch(() => null);
  const tokens = ((user as { pushTokens?: string[] } | null)?.pushTokens ?? []).filter(Boolean);
  if (!tokens.length) return;
  try {
    await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(
        tokens.map((to) => ({ to, title, body, data, sound: 'default' })),
      ),
    });
  } catch (err) {
    logger.debug({ err: (err as Error).message }, 'push delivery failed');
  }
}

export const notificationService = {
  async create(params: {
    userId: string;
    type: NotificationType;
    title: string;
    body: string;
    data?: Record<string, unknown>;
    respectPreferences?: boolean;
  }) {
    if (params.respectPreferences !== false) {
      const user = await User.findById(params.userId).select('settings').lean();
      const prefs = user?.settings?.notifications;
      const key = preferenceKey[params.type];
      if (prefs && key && prefs.pushEnabled === false) return null;
      if (prefs && key && (prefs as unknown as Record<string, unknown>)[key] === false) return null;
    }
    const notification = await Notification.create({
      userId: new Types.ObjectId(params.userId),
      type: params.type,
      title: params.title.slice(0, 120),
      body: params.body.slice(0, 400),
      data: params.data ?? {},
    });
    const dto = notificationDto(notification);
    emitToUser(params.userId, 'notification:new', dto);
    void deliverPush(params.userId, dto.title, dto.body, dto.data);
    return dto;
  },

  async list(userId: string, opts: { cursor?: Date; limit?: number } = {}) {
    const limit = Math.min(opts.limit ?? 30, 50);
    const query: Record<string, unknown> = { userId };
    if (opts.cursor) query.createdAt = { $lt: opts.cursor };
    const rows = await Notification.find(query).sort({ createdAt: -1 }).limit(limit + 1).lean();
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    return {
      items: page.map(notificationDto),
      nextCursor: hasMore ? new Date(page[page.length - 1].createdAt).toISOString() : null,
    };
  },

  async unreadCount(userId: string) {
    return Notification.countDocuments({ userId, isRead: false });
  },

  async markRead(userId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) throw notFound('Notification not found');
    const updated = await Notification.findOneAndUpdate(
      { _id: id, userId },
      { $set: { isRead: true } },
      { new: true },
    );
    if (!updated) throw notFound('Notification not found');
    return notificationDto(updated);
  },

  async markAllRead(userId: string) {
    const result = await Notification.updateMany({ userId, isRead: false }, { $set: { isRead: true } });
    return { updated: result.modifiedCount };
  },

  async remove(userId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) throw forbidden('Notification not found');
    await Notification.deleteOne({ _id: id, userId });
    return { deleted: true };
  },
};
