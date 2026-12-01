import type { Server } from 'socket.io';
import { logger } from '../config/logger';
import { WatchRoom } from '../models/WatchRoom';
import { RoomQueueItem } from '../models/RoomQueueItem';
import { User } from '../models/User';

/**
 * In-process scheduler. It is intentionally dependency-free: jobs are cheap,
 * idempotent queries that run every few minutes. With multiple instances the
 * queries are safe to run concurrently (they are idempotent), and BullMQ can be
 * swapped in if a job ever needs exactly-once semantics.
 */
const timers: NodeJS.Timeout[] = [];

/** Rooms with no activity for this long are ended automatically. */
const ROOM_INACTIVE_MS = 6 * 60 * 60 * 1000;
const SWEEP_INTERVAL_MS = 5 * 60 * 1000;

async function endInactiveRooms(io?: Server) {
  const cutoff = new Date(Date.now() - ROOM_INACTIVE_MS);
  const stale = await WatchRoom.find({
    endedAt: null,
    lastActiveAt: { $lt: cutoff },
  })
    .select('_id members')
    .lean();

  // Only end rooms whose sockets are gone; an active watch party keeps
  // lastActiveAt fresh, but this guards against clock/edge cases.
  for (const room of stale) {
    const roomId = String(room._id);
    const connected = io ? io.of('/').adapter.rooms.get(`room:${roomId}`)?.size ?? 0 : 0;
    if (connected > 0) {
      await WatchRoom.updateOne({ _id: room._id }, { $set: { lastActiveAt: new Date() } });
      continue;
    }
    await WatchRoom.updateOne(
      { _id: room._id },
      { $set: { endedAt: new Date(), playbackState: 'paused' } },
    );
    io?.to(`room:${roomId}`).emit('room:ended', { roomId, reason: 'inactive' });
    logger.info({ roomId }, 'Ended inactive room');
  }
}

async function pruneEndedRoomData() {
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const ended = await WatchRoom.find({ endedAt: { $lt: cutoff } }).select('_id').lean();
  if (ended.length === 0) return;
  const ids = ended.map((r) => r._id);
  const result = await RoomQueueItem.deleteMany({ roomId: { $in: ids } });
  if (result.deletedCount) logger.info({ removed: result.deletedCount }, 'Pruned queues of ended rooms');
}

async function resetStalePresence() {
  const cutoff = new Date(Date.now() - 10 * 60 * 1000);
  const result = await User.updateMany(
    { isOnline: true, lastSeen: { $lt: cutoff } },
    { $set: { isOnline: false } },
  );
  if (result.modifiedCount) logger.debug({ count: result.modifiedCount }, 'Reset stale presence');
}

export function startJobs(io?: Server): void {
  timers.push(
    setInterval(() => {
      void endInactiveRooms(io).catch((err) =>
        logger.warn({ err: (err as Error).message }, 'endInactiveRooms failed'),
      );
      void pruneEndedRoomData().catch(() => undefined);
      void resetStalePresence().catch(() => undefined);
    }, SWEEP_INTERVAL_MS),
  );
  for (const timer of timers) timer.unref?.();
  logger.info('Background jobs started');
}

export function stopJobs(): void {
  for (const timer of timers.splice(0)) clearInterval(timer);
}
