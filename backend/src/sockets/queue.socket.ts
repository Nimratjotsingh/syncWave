import type { Server, Socket } from 'socket.io';
import { z } from 'zod';
import { SocketRateLimiter } from '../middleware/rateLimit';
import { queueService } from '../services/queue.service';
import { ackError, ackOk, requireSocketUser, type Ack } from './context';

const limiter = new SocketRateLimiter(20, 10_000);
const roomRef = z.object({ roomId: z.string().min(1) });

export function registerQueueHandlers(_io: Server, socket: Socket): void {
  const guard = () => {
    if (!limiter.consume(`queue:${socket.id}`)) {
      throw Object.assign(new Error('Slow down'), { code: 'RATE_LIMITED', statusCode: 429 });
    }
    return requireSocketUser(socket as never);
  };

  socket.on('queue:add', async (payload: unknown, ack?: Ack) => {
    try {
      const userId = guard();
      const input = roomRef
        .extend({
          url: z.string().max(2000).optional(),
          mediaId: z.string().max(2000).optional(),
          title: z.string().max(300).optional(),
          thumbnail: z.string().url().max(1000).optional(),
          mediaType: z.enum(['video', 'audio']).optional(),
        })
        .parse(payload);
      ackOk(ack, await queueService.add(input.roomId, userId, input));
    } catch (err) {
      ackError(ack, err);
    }
  });

  socket.on('queue:remove', async (payload: unknown, ack?: Ack) => {
    try {
      const userId = guard();
      const input = roomRef.extend({ itemId: z.string().min(1) }).parse(payload);
      ackOk(ack, await queueService.remove(input.roomId, userId, input.itemId));
    } catch (err) {
      ackError(ack, err);
    }
  });

  socket.on('queue:vote', async (payload: unknown, ack?: Ack) => {
    try {
      const userId = guard();
      const input = roomRef.extend({ itemId: z.string().min(1) }).parse(payload);
      ackOk(ack, await queueService.vote(input.roomId, userId, input.itemId));
    } catch (err) {
      ackError(ack, err);
    }
  });

  socket.on('queue:reorder', async (payload: unknown, ack?: Ack) => {
    try {
      const userId = guard();
      const input = roomRef
        .extend({ orderedIds: z.array(z.string().min(1)).max(200) })
        .parse(payload);
      ackOk(ack, await queueService.reorder(input.roomId, userId, input.orderedIds));
    } catch (err) {
      ackError(ack, err);
    }
  });

  socket.on('queue:next', async (payload: unknown, ack?: Ack) => {
    try {
      const userId = guard();
      const input = roomRef.extend({ itemId: z.string().optional() }).parse(payload);
      ackOk(
        ack,
        await queueService.playNext(input.roomId, userId, {
          forceItemId: input.itemId,
          skipCurrent: true,
        }),
      );
    } catch (err) {
      ackError(ack, err);
    }
  });

  socket.on('queue:clear', async (payload: unknown, ack?: Ack) => {
    try {
      const userId = guard();
      const input = roomRef.parse(payload);
      ackOk(ack, await queueService.clear(input.roomId, userId));
    } catch (err) {
      ackError(ack, err);
    }
  });
}
