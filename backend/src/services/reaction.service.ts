import { Types } from 'mongoose';
import { RoomReaction } from '../models/RoomReaction';
import { WatchRoom } from '../models/WatchRoom';
import { User } from '../models/User';
import { badRequest, forbidden, notFound } from '../utils/errors';
import { emitToRoom } from '../sockets/emitter';
import { memberRole } from './roomAccess';
import { randomToken } from '../utils/crypto';

export const ALLOWED_REACTIONS = ['❤️', '😂', '🔥', '😍', '👏', '😭', '😮', '👍', '👎'] as const;

/**
 * Reactions are ephemeral: the socket broadcast drives the floating animation
 * and nothing per-animation is persisted. Only aggregated counts per room and
 * emoji are kept (one upsert per batch) for "most loved moment" statistics.
 */
const recentByUser = new Map<string, number[]>();

export const reactionService = {
  async send(roomId: string, userId: string, emoji: string) {
    if (!ALLOWED_REACTIONS.includes(emoji as (typeof ALLOWED_REACTIONS)[number])) {
      throw badRequest('Unsupported reaction');
    }
    if (!Types.ObjectId.isValid(roomId)) throw notFound('Room not found');
    const room = await WatchRoom.findOne({ _id: roomId, endedAt: null }).select('members ownerId');
    if (!room) throw notFound('Room not found');
    if (!memberRole(room as never, userId)) throw forbidden('Join the room to react');

    // Burst detection: 4+ reactions inside 1.5s from the same user are coalesced
    // into one burst animation instead of flooding every client.
    const now = Date.now();
    const key = `${roomId}:${userId}`;
    const history = (recentByUser.get(key) ?? []).filter((t) => now - t < 1500);
    history.push(now);
    recentByUser.set(key, history);

    const isBurst = history.length >= 4;
    const [user, media] = await Promise.all([
      User.findById(userId).select('username displayName avatar').lean(),
      WatchRoom.findById(roomId).select('currentMedia playbackPosition').lean(),
    ]);

    const reactionId = randomToken(9);
    const payload = {
      roomId,
      reactionId,
      emoji,
      userId,
      user: {
        id: userId,
        username: user?.username,
        displayName: user?.displayName,
        avatar: user?.avatar,
      },
      mediaPosition: media?.currentMedia ? media.playbackPosition : 0,
      createdAt: new Date(now).toISOString(),
      burst: isBurst,
      burstCount: isBurst ? history.length : 1,
    };

    emitToRoom(roomId, 'reaction:new', payload);
    if (isBurst) {
      emitToRoom(roomId, 'reaction:burst', {
        roomId,
        emoji,
        userId,
        count: history.length,
        createdAt: payload.createdAt,
      });
      recentByUser.set(key, []);
    }

    // Fire-and-forget aggregation; never blocks the animation broadcast.
    void RoomReaction.updateOne(
      { roomId, reactionType: emoji },
      {
        $inc: { totalCount: 1 },
        $set: { lastReactionAt: new Date(now) },
        $setOnInsert: { roomId, reactionType: emoji },
      },
      { upsert: true },
    ).catch(() => undefined);

    return payload;
  },

  async stats(roomId: string) {
    const rows = await RoomReaction.find({ roomId }).sort({ totalCount: -1 }).limit(9).lean();
    return rows.map((r) => ({
      reaction: r.reactionType,
      count: r.totalCount,
      lastReactionAt: r.lastReactionAt,
    }));
  },
};

// Keeps burst bookkeeping bounded for long-running processes.
setInterval(() => {
  const cutoff = Date.now() - 10_000;
  for (const [key, times] of recentByUser) {
    const fresh = times.filter((t) => t > cutoff);
    if (fresh.length === 0) recentByUser.delete(key);
    else recentByUser.set(key, fresh);
  }
}, 60_000).unref?.();
