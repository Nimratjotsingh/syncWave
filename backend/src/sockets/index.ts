import type { Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { getRedisClients } from '../config/cache';
import { User } from '../models/User';
import { verifyAccessToken } from '../utils/tokens';
import { setSocketServer, userRoom } from './emitter';
import { presenceService } from '../services/presence.service';
import { chatService } from '../services/chat.service';
import { roomService } from '../services/room.service';
import { tickSnapshot } from '../services/playback';
import { WatchRoom } from '../models/WatchRoom';
import { registerChatHandlers } from './chat.socket';
import { registerRoomHandlers, getActiveRoomIds } from './room.socket';
import { registerPlaybackHandlers } from './playback.socket';
import { registerQueueHandlers } from './queue.socket';
import { registerReactionHandlers } from './reaction.socket';
import { registerVoiceHandlers } from './voice.socket';
import type { AppSocket } from './context';

export { getActiveRoomIds };

export function initSocketServer(httpServer: HttpServer): Server {
  const io = new Server(httpServer, {
    cors: {
      origin: env.corsOrigins === '*' ? true : env.corsOrigins,
      credentials: true,
    },
    transports: ['websocket', 'polling'],
    pingInterval: 25_000,
    pingTimeout: 20_000,
    maxHttpBufferSize: 1e6,
    connectionStateRecovery: {
      maxDisconnectionDuration: 2 * 60 * 1000,
      skipMiddlewares: false,
    },
  });

  // Horizontal scaling: a shared adapter fans room broadcasts between instances.
  const clients = getRedisClients();
  if (clients) {
    io.adapter(createAdapter(clients.pub, clients.sub));
    logger.info('Socket.IO using Redis adapter');
  } else {
    logger.info('Socket.IO using in-memory adapter (single instance)');
  }

  io.use(async (socket, next) => {
    try {
      const token =
        (socket.handshake.auth?.token as string | undefined) ??
        (socket.handshake.headers.authorization?.startsWith('Bearer ')
          ? socket.handshake.headers.authorization.slice(7)
          : undefined);
      if (!token) return next(new Error('UNAUTHORIZED'));
      const payload = verifyAccessToken(token);
      if (payload.typ !== 'access') return next(new Error('UNAUTHORIZED'));
      const user = await User.findOne({ _id: payload.sub, deletedAt: null })
        .select('_id username tokenVersion')
        .lean();
      if (!user) return next(new Error('UNAUTHORIZED'));
      if ((payload.ver ?? 0) !== (user.tokenVersion ?? 0)) return next(new Error('UNAUTHORIZED'));
      socket.data.userId = String(user._id);
      socket.data.username = user.username;
      socket.data.voiceMuted = false;
      socket.data.connectedAt = Date.now();
      next();
    } catch {
      next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', async (socket) => {
    const raw = socket as unknown as AppSocket;
    const userId = String(socket.data.userId);
    socket.join(userRoom(userId));

    // Attach handlers before any await: clients emit as soon as they connect, and
    // Socket.IO drops packets whose event has no listener yet.
    registerChatHandlers(io, raw);
    registerRoomHandlers(io, raw);
    registerPlaybackHandlers(io, raw);
    registerQueueHandlers(io, raw);
    registerReactionHandlers(io, raw);
    registerVoiceHandlers(io, raw);

    await presenceService.online(userId, socket.id);
    await chatService.joinConversationRooms(socket.id, userId);

    socket.emit('session:ready', {
      userId,
      socketId: socket.id,
      serverTime: Date.now(),
      recovery: socket.recovered ?? false,
    });

    // Catch-up after a missed connection: tell the client what it should fetch.
    if (socket.recovered) {
      logger.debug({ userId }, 'socket recovered');
    }

    socket.on('disconnect', async (reason) => {
      try {
        await presenceService.offline(userId, socket.id);
        const activeRooms = getActiveRoomIds(userId);
        for (const roomId of activeRooms) {
          io.to(`room:${roomId}`).emit('room:presence', {
            roomId,
            userId,
            online: false,
          });
        }
      } catch (err) {
        logger.debug({ err: (err as Error).message, reason }, 'disconnect cleanup failed');
      }
    });
  });

  setSocketServer(io);
  startReconciliationLoop(io);
  return io;
}

/**
 * Low-frequency reconciliation: every RECONCILE_INTERVAL_MS (10s) active rooms
 * that are playing receive a single authoritative tick. That is 6 small frames
 * per minute per room instead of a per-tick position broadcast.
 */
function startReconciliationLoop(io: Server) {
  const timer = setInterval(async () => {
    try {
      const roomIds = new Set<string>();
      for (const [, sockets] of io.of('/').sockets) {
        for (const room of sockets.rooms) {
          if (room.startsWith('room:')) roomIds.add(room.slice(5));
        }
      }
      if (roomIds.size === 0) return;
      const rooms = await WatchRoom.find({
        _id: { $in: [...roomIds] },
        playbackState: 'playing',
        endedAt: null,
      }).select(
        'playbackState playbackPosition playbackUpdatedAt playbackRate playbackRevision currentMedia',
      );
      for (const room of rooms) {
        io.to(`room:${String(room._id)}`).emit('playback:sync', tickSnapshot(room, Date.now()));
      }
    } catch (err) {
      logger.debug({ err: (err as Error).message }, 'reconciliation tick failed');
    }
  }, 10_000);
  timer.unref?.();
}

/** Emits presence/room snapshot used when a user opens the app. */
export async function bootstrapSocketForUser(io: Server, userId: string) {
  const rooms = await roomService.myRooms(userId);
  io.to(userRoom(userId)).emit('bootstrap', { rooms });
}
