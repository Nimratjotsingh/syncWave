import { Types } from 'mongoose';
import { cache } from '../config/cache';
import { logger } from '../config/logger';
import { AdminAuditLog, type AdminAuditAction } from '../models/AdminAuditLog';
import { Message } from '../models/Message';
import { RefreshToken } from '../models/RefreshToken';
import { RoomMessage } from '../models/RoomMessage';
import { RoomReport } from '../models/RoomReport';
import { User } from '../models/User';
import { WatchRoom } from '../models/WatchRoom';
import { emitToRoom } from '../sockets/emitter';
import type { Request, Response } from '../types/http';
import { badRequest, notFound } from '../utils/errors';

const DAY_MS = 24 * 60 * 60 * 1000;
const REPORT_STATUSES = ['open', 'reviewing', 'resolved', 'dismissed'] as const;

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const startOfToday = () => {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  return date;
};

const dayKey = (date: Date) => date.toISOString().slice(0, 10);

/** Zero-filled day buckets so charts never render gaps. */
function fillSeries(days: number, rows: Array<{ _id: string; count: number }>) {
  const byDay = new Map(rows.map((row) => [row._id, row.count]));
  const out: Array<{ day: string; count: number }> = [];
  const start = startOfToday();
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(start.getTime() - offset * DAY_MS);
    out.push({ day: dayKey(date), count: byDay.get(dayKey(date)) ?? 0 });
  }
  return out;
}

const pageParams = (req: Request) => ({
  page: Math.max(1, Number(req.query.page) || 1),
  limit: 20,
  q: String(req.query.q ?? '').trim().slice(0, 80),
});

/**
 * Writes an audit entry for a successful admin action. Auditing must never make
 * the action itself fail, so write errors are logged and swallowed.
 */
async function recordAudit(
  req: Request,
  action: AdminAuditAction,
  targetType: 'user' | 'room' | 'report',
  targetId: string,
  detail: string,
): Promise<void> {
  const actorId = req.auth?.userId;
  if (!actorId) return;
  try {
    await AdminAuditLog.create({
      actorId: new Types.ObjectId(actorId),
      actorUsername: req.auth?.username ?? 'unknown',
      action,
      targetType,
      targetId,
      detail: detail.slice(0, 300),
    });
  } catch (err) {
    logger.warn({ err: (err as Error).message, action }, 'Failed to write admin audit entry');
  }
}

export const adminController = {
  /** Everything the dashboard needs, in one round trip. */
  async overview(_req: Request, res: Response) {
    const since = new Date(startOfToday().getTime() - 13 * DAY_MS);
    const today = startOfToday();
    const weekAgo = new Date(Date.now() - 7 * DAY_MS);

    const [
      userTotal,
      userOnline,
      userNewToday,
      userActiveWeek,
      roomTotal,
      roomLive,
      roomEnded,
      roomToday,
      roomMessagesToday,
      directMessagesToday,
      openReports,
    ] = await Promise.all([
      User.countDocuments({ deletedAt: null }),
      User.countDocuments({ deletedAt: null, isOnline: true }),
      User.countDocuments({ deletedAt: null, createdAt: { $gte: today } }),
      User.countDocuments({ deletedAt: null, lastSeen: { $gte: weekAgo } }),
      WatchRoom.countDocuments(),
      WatchRoom.countDocuments({ endedAt: null }),
      WatchRoom.countDocuments({ endedAt: { $ne: null } }),
      WatchRoom.countDocuments({ createdAt: { $gte: today } }),
      RoomMessage.countDocuments({ createdAt: { $gte: today } }),
      Message.countDocuments({ createdAt: { $gte: today } }),
      RoomReport.countDocuments({ status: { $in: ['open', 'reviewing'] } }),
    ]);

    const [userSeries, roomSeries, categories, providers, privacy] = await Promise.all([
      User.aggregate<{ _id: string; count: number }>([
        { $match: { deletedAt: null, createdAt: { $gte: since } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            count: { $sum: 1 },
          },
        },
      ]),
      WatchRoom.aggregate<{ _id: string; count: number }>([
        { $match: { createdAt: { $gte: since } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            count: { $sum: 1 },
          },
        },
      ]),
      WatchRoom.aggregate<{ _id: string; count: number }>([
        { $match: { endedAt: null } },
        { $group: { _id: '$category', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      WatchRoom.aggregate<{ _id: string; count: number }>([
        { $match: { endedAt: null, 'currentMedia.provider': { $ne: null } } },
        { $group: { _id: '$currentMedia.provider', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      WatchRoom.aggregate<{ _id: string; count: number }>([
        { $match: { endedAt: null } },
        { $group: { _id: '$privacy', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
    ]);

    const [recentUsers, recentRooms] = await Promise.all([
      User.find({ deletedAt: null })
        .sort({ createdAt: -1 })
        .limit(5)
        .select('username displayName email avatar role isOnline createdAt')
        .lean(),
      WatchRoom.find({ endedAt: null })
        .sort({ createdAt: -1 })
        .limit(5)
        .populate('ownerId', 'username displayName')
        .select('name roomCode privacy category members currentMedia playbackState createdAt')
        .lean(),
    ]);

    res.json({
      success: true,
      data: {
        users: {
          total: userTotal,
          online: userOnline,
          newToday: userNewToday,
          activeWeek: userActiveWeek,
        },
        rooms: {
          total: roomTotal,
          live: roomLive,
          ended: roomEnded,
          createdToday: roomToday,
        },
        messages: { today: roomMessagesToday + directMessagesToday },
        reports: { open: openReports },
        series: {
          days: fillSeries(14, userSeries).map((entry) => entry.day),
          users: fillSeries(14, userSeries).map((entry) => entry.count),
          rooms: fillSeries(14, roomSeries).map((entry) => entry.count),
        },
        categories: categories.map((row) => ({ name: row._id, count: row.count })),
        providers: providers.map((row) => ({ name: row._id, count: row.count })),
        privacy: privacy.map((row) => ({ name: row._id, count: row.count })),
        recentUsers: recentUsers.map((user) => ({
          id: String(user._id),
          username: user.username,
          displayName: user.displayName,
          email: user.email,
          avatar: user.avatar,
          role: user.role ?? 'user',
          online: Boolean(user.isOnline),
          createdAt: user.createdAt,
        })),
        recentRooms: recentRooms.map((room) => ({
          id: String(room._id),
          name: room.name,
          roomCode: room.roomCode,
          privacy: room.privacy,
          category: room.category,
          members: room.members?.length ?? 0,
          mediaTitle: room.currentMedia?.title ?? null,
          owner: (room.ownerId as unknown as { displayName?: string; username?: string } | null) ?? null,
          createdAt: room.createdAt,
        })),
        generatedAt: new Date().toISOString(),
      },
    });
  },

  async users(req: Request, res: Response) {
    const { page, limit, q } = pageParams(req);
    const filter: Record<string, unknown> = {};
    if (q) {
      const pattern = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ username: pattern }, { displayName: pattern }, { email: pattern }];
    }
    const [users, total] = await Promise.all([
      User.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .select('username displayName email avatar role isOnline emailVerified suspendedAt createdAt lastSeen')
        .lean(),
      User.countDocuments(filter),
    ]);
    const ids = users.map((user) => user._id);
    const [owned, joined] = await Promise.all([
      WatchRoom.aggregate<{ _id: Types.ObjectId; count: number }>([
        { $match: { ownerId: { $in: ids } } },
        { $group: { _id: '$ownerId', count: { $sum: 1 } } },
      ]),
      WatchRoom.aggregate<{ _id: Types.ObjectId; count: number }>([
        { $match: { 'members.userId': { $in: ids } } },
        { $unwind: '$members' },
        { $match: { 'members.userId': { $in: ids } } },
        { $group: { _id: '$members.userId', count: { $sum: 1 } } },
      ]),
    ]);
    const ownedMap = new Map(owned.map((row) => [String(row._id), row.count]));
    const joinedMap = new Map(joined.map((row) => [String(row._id), row.count]));

    res.json({
      success: true,
      data: {
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
        items: users.map((user) => ({
          id: String(user._id),
          username: user.username,
          displayName: user.displayName,
          email: user.email,
          avatar: user.avatar,
          role: user.role ?? 'user',
          online: Boolean(user.isOnline),
          emailVerified: Boolean(user.emailVerified),
          suspended: Boolean(user.suspendedAt),
          suspendedAt: user.suspendedAt ?? null,
          createdAt: user.createdAt,
          lastSeen: user.lastSeen,
          roomsOwned: ownedMap.get(String(user._id)) ?? 0,
          roomsJoined: joinedMap.get(String(user._id)) ?? 0,
          isSelf: String(user._id) === req.auth?.userId,
        })),
      },
    });
  },

  async updateUser(req: Request, res: Response) {
    if (!Types.ObjectId.isValid(req.params.id)) throw badRequest('Invalid user id');
    const body = req.body as { role?: unknown; suspended?: unknown };
    const user = await User.findById(req.params.id);
    if (!user) throw notFound('User not found');

    const isSelf = String(user._id) === req.auth?.userId;
    const previousRole = user.role ?? 'user';
    const wasSuspended = Boolean(user.suspendedAt);
    const nextRole = body.role === 'admin' || body.role === 'user' ? body.role : undefined;
    const nextSuspended = typeof body.suspended === 'boolean' ? body.suspended : undefined;
    if (isSelf && (nextRole !== undefined || nextSuspended !== undefined)) {
      throw badRequest('You cannot change your own role or suspension');
    }

    if (nextRole !== undefined) user.role = nextRole;
    if (nextSuspended !== undefined) {
      user.suspendedAt = nextSuspended ? new Date() : null;
      if (nextSuspended) {
        // Revoke every live session, not just the current access token.
        user.tokenVersion = (user.tokenVersion ?? 0) + 1;
        await RefreshToken.updateMany(
          { userId: user._id, revokedAt: null },
          { $set: { revokedAt: new Date() } },
        );
      }
    }
    await user.save();
    await cache.del(`auth:user:${String(user._id)}`);

    if (nextRole !== undefined && nextRole !== previousRole) {
      await recordAudit(
        req,
        'user.role',
        'user',
        String(user._id),
        `${nextRole === 'admin' ? 'Promoted' : 'Demoted'} @${user.username} to ${nextRole}`,
      );
    }
    if (nextSuspended !== undefined && nextSuspended !== wasSuspended) {
      await recordAudit(
        req,
        nextSuspended ? 'user.suspend' : 'user.restore',
        'user',
        String(user._id),
        `${nextSuspended ? 'Suspended' : 'Restored'} @${user.username}`,
      );
    }

    res.json({
      success: true,
      data: {
        id: String(user._id),
        role: user.role,
        suspended: Boolean(user.suspendedAt),
      },
    });
  },

  async rooms(req: Request, res: Response) {
    const { page, limit, q } = pageParams(req);
    const status = String(req.query.status ?? 'live');
    const filter: Record<string, unknown> = {};
    if (status === 'live') filter.endedAt = null;
    else if (status === 'ended') filter.endedAt = { $ne: null };
    if (q) {
      const pattern = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ name: pattern }, { roomCode: pattern }];
    }
    const [rooms, total] = await Promise.all([
      WatchRoom.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('ownerId', 'username displayName')
        .select('name roomCode privacy category members currentMedia playbackState createdAt lastActiveAt endedAt')
        .lean(),
      WatchRoom.countDocuments(filter),
    ]);
    res.json({
      success: true,
      data: {
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
        items: rooms.map((room) => ({
          id: String(room._id),
          name: room.name,
          roomCode: room.roomCode,
          privacy: room.privacy,
          category: room.category,
          members: room.members?.length ?? 0,
          mediaTitle: room.currentMedia?.title ?? null,
          provider: room.currentMedia?.provider ?? null,
          playbackState: room.playbackState,
          owner: (room.ownerId as unknown as { username?: string; displayName?: string } | null) ?? null,
          createdAt: room.createdAt,
          lastActiveAt: room.lastActiveAt,
          endedAt: room.endedAt,
        })),
      },
    });
  },

  async endRoom(req: Request, res: Response) {
    if (!Types.ObjectId.isValid(req.params.id)) throw badRequest('Invalid room id');
    const room = await WatchRoom.findById(req.params.id);
    if (!room) throw notFound('Room not found');
    if (!room.endedAt) {
      room.endedAt = new Date();
      room.playbackState = 'paused';
      room.playbackRevision += 1;
      await room.save();
      await recordAudit(
        req,
        'room.end',
        'room',
        String(room._id),
        `Ended “${room.name}” (#${room.roomCode})`,
      );
      emitToRoom(String(room._id), 'room:ended', { roomId: String(room._id) });
    }
    res.json({ success: true, data: { id: String(room._id), endedAt: room.endedAt } });
  },

  async reports(req: Request, res: Response) {
    const status = String(req.query.status ?? 'open');
    const filter: Record<string, unknown> = {};
    if (status !== 'all') filter.status = status;
    const reports = await RoomReport.find(filter)
      .sort({ createdAt: -1 })
      .limit(100)
      .populate('roomId', 'name roomCode')
      .populate('reportedBy', 'username displayName')
      .lean();
    res.json({
      success: true,
      data: reports.map((report) => ({
        id: String(report._id),
        reason: report.reason,
        description: report.description,
        status: report.status,
        room: (report.roomId as unknown as { name?: string; roomCode?: string } | null) ?? null,
        reporter: (report.reportedBy as unknown as { username?: string; displayName?: string } | null) ?? null,
        createdAt: report.createdAt,
      })),
    });
  },

  async updateReport(req: Request, res: Response) {
    if (!Types.ObjectId.isValid(req.params.id)) throw badRequest('Invalid report id');
    const status = String((req.body as { status?: unknown }).status ?? '');
    if (!REPORT_STATUSES.includes(status as (typeof REPORT_STATUSES)[number])) {
      throw badRequest('Invalid report status');
    }
    const report = await RoomReport.findById(req.params.id);
    if (!report) throw notFound('Report not found');
    const previousStatus = report.status;
    report.status = status as (typeof REPORT_STATUSES)[number];
    if (req.auth?.userId) report.reviewedBy = new Types.ObjectId(req.auth.userId);
    await report.save();
    if (previousStatus !== status) {
      await recordAudit(
        req,
        'report.update',
        'report',
        String(report._id),
        `Marked report ${previousStatus} → ${status}`,
      );
    }
    res.json({ success: true, data: { id: String(report._id), status: report.status } });
  },

  /** Newest-first audit trail of admin actions performed from any console. */
  async audit(_req: Request, res: Response) {
    const entries = await AdminAuditLog.find().sort({ createdAt: -1 }).limit(100).lean();
    res.json({
      success: true,
      data: {
        items: entries.map((entry) => ({
          id: String(entry._id),
          action: entry.action,
          actor: entry.actorUsername,
          targetType: entry.targetType,
          targetId: entry.targetId,
          detail: entry.detail,
          at: entry.createdAt,
        })),
      },
    });
  },
};
