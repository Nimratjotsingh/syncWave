import type { Server, Socket } from 'socket.io';
import { z } from 'zod';
import { SocketRateLimiter } from '../middleware/rateLimit';
import { chatService } from '../services/chat.service';
import { conversationRoom, emitToConversation, userRoom } from './emitter';
import { ackError, ackOk, requireSocketUser, type Ack } from './context';

const messageSendSchema = z.object({
  conversationId: z.string().min(1),
  clientId: z.string().min(1).max(80).optional(),
  messageType: z.enum(['text', 'image', 'video', 'audio', 'file']).optional(),
  content: z.string().max(4000).optional(),
  mediaUrl: z.string().url().max(1000).optional(),
  mediaMeta: z.record(z.string(), z.unknown()).optional(),
  replyToId: z.string().min(1).optional(),
});

const sendLimiter = new SocketRateLimiter(20, 10_000);
const typingLimiter = new SocketRateLimiter(20, 10_000);

function parse<T>(schema: z.ZodType<T>, payload: unknown): T {
  return schema.parse(payload ?? {});
}

export function registerChatHandlers(io: Server, socket: Socket): void {
  const user = () => requireSocketUser(socket as never);

  socket.on('message:send', async (payload: unknown, ack?: Ack) => {
    try {
      const userId = user();
      if (!sendLimiter.consume(`msg:${socket.id}`)) {
        throw Object.assign(new Error('Sending too fast'), { code: 'RATE_LIMITED', statusCode: 429 });
      }
      const input = parse(messageSendSchema, payload);
      const dto = await chatService.sendMessage({ ...input, senderId: userId });
      // The sender already received the broadcast in the conversation room.
      ackOk(ack, dto);
    } catch (err) {
      ackError(ack, err);
    }
  });

  socket.on('message:delivered', async (payload: unknown, ack?: Ack) => {
    try {
      const { conversationId } = parse(z.object({ conversationId: z.string().min(1) }), payload);
      ackOk(ack, await chatService.markDelivered(conversationId, user()));
    } catch (err) {
      ackError(ack, err);
    }
  });

  socket.on('message:read', async (payload: unknown, ack?: Ack) => {
    try {
      const { conversationId, upToMessageId } = parse(
        z.object({ conversationId: z.string().min(1), upToMessageId: z.string().optional() }),
        payload,
      );
      ackOk(ack, await chatService.markRead(conversationId, user(), upToMessageId));
    } catch (err) {
      ackError(ack, err);
    }
  });

  socket.on('message:edit', async (payload: unknown, ack?: Ack) => {
    try {
      const { messageId, content } = parse(
        z.object({ messageId: z.string().min(1), content: z.string().min(1).max(4000) }),
        payload,
      );
      ackOk(ack, await chatService.editMessage(messageId, user(), content));
    } catch (err) {
      ackError(ack, err);
    }
  });

  socket.on('message:delete', async (payload: unknown, ack?: Ack) => {
    try {
      const { messageId, scope } = parse(
        z.object({ messageId: z.string().min(1), scope: z.enum(['me', 'everyone']).default('me') }),
        payload,
      );
      ackOk(ack, await chatService.deleteMessage(messageId, user(), scope ?? 'me'));
    } catch (err) {
      ackError(ack, err);
    }
  });

  socket.on('typing:start', async (payload: unknown) => {
    try {
      if (!typingLimiter.consume(`typing:${socket.id}`)) return;
      const { conversationId } = parse(z.object({ conversationId: z.string().min(1) }), payload);
      const participants = await chatService.participantIdsOf(conversationId);
      if (!participants.includes(user())) return;
      socket.to(conversationRoom(conversationId)).emit('typing:start', {
        conversationId,
        userId: user(),
        username: socket.data.username,
      });
    } catch {
      /* typing is best-effort and never acknowledged */
    }
  });

  socket.on('typing:stop', async (payload: unknown) => {
    try {
      if (!typingLimiter.consume(`typing:${socket.id}`)) return;
      const { conversationId } = parse(z.object({ conversationId: z.string().min(1) }), payload);
      const participants = await chatService.participantIdsOf(conversationId);
      if (!participants.includes(user())) return;
      socket.to(conversationRoom(conversationId)).emit('typing:stop', {
        conversationId,
        userId: user(),
      });
    } catch {
      /* noop */
    }
  });

  /** Joining a conversation room is authorised server-side. */
  socket.on('conversation:join', async (payload: unknown, ack?: Ack) => {
    try {
      const { conversationId } = parse(z.object({ conversationId: z.string().min(1) }), payload);
      const participants = await chatService.participantIdsOf(conversationId);
      if (!participants.includes(user())) {
        throw Object.assign(new Error('Not a participant'), { code: 'FORBIDDEN', statusCode: 403 });
      }
      socket.join(conversationRoom(conversationId));
      ackOk(ack, { conversationId });
    } catch (err) {
      ackError(ack, err);
    }
  });

  /** Delivery sync after reconnect: which conversations have new messages. */
  socket.on('chat:sync', async (_payload: unknown, ack?: Ack) => {
    try {
      const conversations = await chatService.listConversations(user());
      ackOk(ack, { conversations });
      io.to(userRoom(user())).emit('chat:synced');
    } catch (err) {
      ackError(ack, err);
    }
  });

  // Re-broadcast edits that arrive over REST so other clients stay consistent.
  void emitToConversation;
}
