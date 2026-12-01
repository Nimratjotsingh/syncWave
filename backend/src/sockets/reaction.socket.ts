import type { Server, Socket } from 'socket.io';
import { z } from 'zod';
import { SocketRateLimiter } from '../middleware/rateLimit';
import { reactionService } from '../services/reaction.service';
import { ackError, ackOk, requireSocketUser, type Ack } from './context';

// 8 reactions per 2s: enough for a burst animation, too slow to flood clients.
const limiter = new SocketRateLimiter(8, 2_000);
const schema = z.object({ roomId: z.string().min(1), emoji: z.string().min(1).max(16) });

export function registerReactionHandlers(_io: Server, socket: Socket): void {
  socket.on('reaction:send', async (payload: unknown, ack?: Ack) => {
    try {
      const userId = requireSocketUser(socket as never);
      if (!limiter.consume(`reaction:${socket.id}`)) {
        throw Object.assign(new Error('Too many reactions'), { code: 'RATE_LIMITED', statusCode: 429 });
      }
      const input = schema.parse(payload);
      ackOk(ack, await reactionService.send(input.roomId, userId, input.emoji));
    } catch (err) {
      ackError(ack, err);
    }
  });
}
