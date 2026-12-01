import { cache, isRedisEnabled } from '../config/cache';
import { logger } from '../config/logger';
import { User } from '../models/User';
import { emitToUsers } from '../sockets/emitter';

/**
 * Presence is reference-counted per user because one account may have several
 * devices/sockets open. With Redis configured the counter is shared between
 * instances so a user is only marked offline when the last instance drops them.
 */
const localSockets = new Map<string, Set<string>>();
const ONLINE_TTL_MS = 70_000;

function localCount(userId: string): number {
  return localSockets.get(userId)?.size ?? 0;
}

const redisKey = (userId: string) => `presence:${userId}`;

async function isOnlineAnywhere(userId: string): Promise<boolean> {
  if (localCount(userId) > 0) return true;
  if (!isRedisEnabled()) return false;
  const value = await cache.get(redisKey(userId));
  return Boolean(value);
}

export const presenceService = {
  async online(userId: string, socketId: string): Promise<boolean> {
    let sockets = localSockets.get(userId);
    if (!sockets) {
      sockets = new Set();
      localSockets.set(userId, sockets);
    }
    const wasEmpty = sockets.size === 0;
    sockets.add(socketId);

    if (isRedisEnabled()) {
      try {
        // TTL acts as a heartbeat fallback if an instance dies without cleanup.
        await cache.setJson(redisKey(userId), Date.now(), ONLINE_TTL_MS);
      } catch (err) {
        logger.debug({ err: (err as Error).message }, 'presence redis write failed');
      }
    }

    if (wasEmpty) {
      await User.updateOne({ _id: userId }, { $set: { isOnline: true, lastSeen: new Date() } });
      await broadcastPresence(userId, true);
    }
    return wasEmpty;
  },

  async offline(userId: string, socketId: string): Promise<boolean> {
    const sockets = localSockets.get(userId);
    sockets?.delete(socketId);
    if (sockets && sockets.size > 0) return false;
    localSockets.delete(userId);

    if (isRedisEnabled()) {
      const stillOnlineElsewhere = await cache.get(redisKey(userId));
      // Another instance may still hold a connection; TTL expires quickly.
      if (stillOnlineElsewhere) return false;
    }
    const lastSeen = new Date();
    await User.updateOne({ _id: userId }, { $set: { isOnline: false, lastSeen } });
    await broadcastPresence(userId, false, lastSeen);
    return true;
  },

  async isOnline(userId: string): Promise<boolean> {
    return isOnlineAnywhere(userId);
  },

  async onlineFriends(userId: string): Promise<string[]> {
    const user = await User.findById(userId).select('friends').lean();
    const friends = (user?.friends ?? []).map(String);
    if (friends.length === 0) return [];
    const online = await User.find({ _id: { $in: friends }, isOnline: true }).select('_id').lean();
    return online.map((u) => String(u._id));
  },
};

async function broadcastPresence(userId: string, online: boolean, lastSeen?: Date) {
  const user = await User.findById(userId).select('friends').lean();
  const friends = (user?.friends ?? []).map(String);
  if (friends.length === 0) return;
  emitToUsers(friends, online ? 'user:online' : 'user:offline', {
    userId,
    online,
    lastSeen: lastSeen?.toISOString(),
  });
}
