import type { Server, Socket } from 'socket.io';
import { z } from 'zod';
import { SocketRateLimiter } from '../middleware/rateLimit';
import { roomService } from '../services/room.service';
import { measureDrift } from '../services/playback';
import { WatchRoom } from '../models/WatchRoom';
import { ackError, ackOk, requireSocketUser, type Ack } from './context';

const commandLimiter = new SocketRateLimiter(15, 5_000);
const syncLimiter = new SocketRateLimiter(10, 10_000);

const roomRef = z.object({
  roomId: z.string().min(1),
  revision: z.number().int().optional(),
  clientAt: z.number().optional(),
});

const schemas = {
  play: roomRef.extend({ position: z.number().min(0).optional() }),
  pause: roomRef.extend({ position: z.number().min(0).optional() }),
  seek: roomRef.extend({ position: z.number().min(0) }),
  speed: roomRef.extend({ rate: z.number().min(0.25).max(4) }),
  media: roomRef.extend({ url: z.string().min(1).optional(), mediaId: z.string().min(1).optional() }),
};

function guard(socket: Socket) {
  if (!commandLimiter.consume(`pb:${socket.id}`)) {
    throw Object.assign(new Error('Slow down'), { code: 'RATE_LIMITED', statusCode: 429 });
  }
  return requireSocketUser(socket as never);
}

export function registerPlaybackHandlers(_io: Server, socket: Socket): void {
  const handle = (type: 'play' | 'pause' | 'seek' | 'speed') => async (payload: unknown, ack?: Ack) => {
    try {
      const userId = guard(socket);
      const input = schemas[type].parse(payload);
      const snapshot = await roomService.applyPlaybackCommand(
        input.roomId,
        userId,
        { type, ...input } as never,
      );
      ackOk(ack, snapshot);
    } catch (err) {
      ackError(ack, err);
    }
  };

  socket.on('playback:play', handle('play'));
  socket.on('playback:pause', handle('pause'));
  socket.on('playback:seek', handle('seek'));
  socket.on('playback:speed-change', handle('speed'));

  socket.on('playback:media-change', async (payload: unknown, ack?: Ack) => {
    try {
      const userId = guard(socket);
      const input = schemas.media.parse(payload);
      if (!input.url && !input.mediaId) {
        throw Object.assign(new Error('Provide a media url or id'), { code: 'BAD_REQUEST', statusCode: 400 });
      }
      const result = await roomService.changeMedia(input.roomId, userId, {
        url: input.url,
        mediaId: input.mediaId,
      });
      ackOk(ack, result);
    } catch (err) {
      ackError(ack, err);
    }
  });

  socket.on('playback:request-state', async (payload: unknown, ack?: Ack) => {
    try {
      const { roomId } = roomRef.parse(payload);
      ackOk(ack, await roomService.playbackSnapshot(roomId));
    } catch (err) {
      ackError(ack, err);
    }
  });

  /**
   * Drift probe: clients report their local position; the server replies with
   * the authoritative one and tells the client whether to resync. Nothing is
   * persisted here, so this is cheap enough to run every few seconds.
   */
  socket.on('playback:client-position', async (payload: unknown, ack?: Ack) => {
    try {
      if (!syncLimiter.consume(`sync:${socket.id}`)) {
        ackOk(ack, { throttled: true });
        return;
      }
      const userId = requireSocketUser(socket as never);
      const input = roomRef.extend({ position: z.number().min(0) }).parse(payload);
      const room = await WatchRoom.findOne({ _id: input.roomId, endedAt: null }).select(
        'members ownerId playbackState playbackPosition playbackUpdatedAt playbackRate playbackRevision currentMedia',
      );
      if (!room || !room.members.some((m) => String(m.userId) === userId)) {
        throw Object.assign(new Error('Not in this room'), { code: 'FORBIDDEN', statusCode: 403 });
      }
      const report = measureDrift(room, input.position, Date.now());
      ackOk(ack, {
        ...report,
        state: room.playbackState,
        revision: room.playbackRevision,
        serverTime: Date.now(),
      });
    } catch (err) {
      ackError(ack, err);
    }
  });
}
