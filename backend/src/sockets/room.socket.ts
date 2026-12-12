import type { Server, Socket } from 'socket.io';
import { z } from 'zod';
import { SocketRateLimiter } from '../middleware/rateLimit';
import { roomService } from '../services/room.service';
import { emitToRoom, watchRoom } from './emitter';
import { ackError, ackOk, requireSocketUser, type Ack } from './context';

/** userId → rooms this socket's user has joined (for presence on disconnect). */
const userRooms = new Map<string, Set<string>>();
const roomSockets = new Map<string, Set<string>>();

export function getActiveRoomIds(userId: string): string[] {
  return [...(userRooms.get(userId) ?? [])];
}

const messageLimiter = new SocketRateLimiter(30, 10_000);
const inviteLimiter = new SocketRateLimiter(10, 60_000);

function trackJoin(userId: string, socketId: string, roomId: string) {
  let set = userRooms.get(userId);
  if (!set) {
    set = new Set();
    userRooms.set(userId, set);
  }
  set.add(roomId);
  let sockets = roomSockets.get(roomId);
  if (!sockets) {
    sockets = new Set();
    roomSockets.set(roomId, sockets);
  }
  sockets.add(socketId);
}

function trackLeave(userId: string, socketId: string, roomId: string) {
  userRooms.get(userId)?.delete(roomId);
  const sockets = roomSockets.get(roomId);
  sockets?.delete(socketId);
  if (sockets && sockets.size === 0) roomSockets.delete(roomId);
}

/** Grace period before an empty room is closed, so reloads/reconnects survive. */
const EMPTY_ROOM_GRACE_MS = 30_000;
const closeTimers = new Map<string, ReturnType<typeof setTimeout>>();

function cancelEmptyClose(roomId: string) {
  const timer = closeTimers.get(roomId);
  if (timer) {
    clearTimeout(timer);
    closeTimers.delete(roomId);
  }
}

/** No participants left: close the room unless someone reconnects in time. */
function scheduleEmptyClose(io: Server, roomId: string) {
  if (closeTimers.has(roomId)) return;
  const timer = setTimeout(() => {
    closeTimers.delete(roomId);
    void (async () => {
      const connected = io.of('/').adapter.rooms.get(watchRoom(roomId))?.size ?? 0;
      if (connected > 0) return;
      await roomService.endIfEmpty(roomId, connected);
    })().catch(() => undefined);
  }, EMPTY_ROOM_GRACE_MS);
  timer.unref?.();
  closeTimers.set(roomId, timer);
}

export function registerRoomHandlers(io: Server, socket: Socket): void {
  const userId = () => requireSocketUser(socket as never);

  socket.on('room:join', async (payload: unknown, ack?: Ack) => {
    try {
      const { roomId } = z.object({ roomId: z.string().min(1) }).parse(payload);
      const result = await roomService.join(roomId, userId());
      socket.join(watchRoom(roomId));
      trackJoin(userId(), socket.id, roomId);
      cancelEmptyClose(roomId);
      socket.to(watchRoom(roomId)).emit('room:presence', { roomId, userId: userId(), online: true });

      // Late joiners always receive a fresh authoritative snapshot + queue.
      const playback = await roomService.playbackSnapshot(roomId);
      ackOk(ack, {
        room: result.room,
        playback,
        serverTime: Date.now(),
        rejoined: !result.joined,
      });
    } catch (err) {
      ackError(ack, err);
    }
  });

  socket.on('room:leave', async (payload: unknown, ack?: Ack) => {
    try {
      const { roomId, keepMembership } = z
        .object({ roomId: z.string().min(1), keepMembership: z.boolean().optional() })
        .parse(payload);
      socket.leave(watchRoom(roomId));
      trackLeave(userId(), socket.id, roomId);
      // Stepping out of the room screen keeps membership, so tell the room they
      // are gone (leaving for good is announced by roomService.leave instead).
      if (keepMembership) {
        emitToRoom(roomId, 'room:presence', { roomId, userId: userId(), online: false });
      }
      if (!keepMembership) await roomService.leave(roomId, userId());
      if ((roomSockets.get(roomId)?.size ?? 0) === 0) scheduleEmptyClose(io, roomId);
      ackOk(ack, { left: true });
    } catch (err) {
      ackError(ack, err);
    }
  });

  socket.on('room:message:send', async (payload: unknown, ack?: Ack) => {
    try {
      if (!messageLimiter.consume(`roommsg:${socket.id}`)) {
        throw Object.assign(new Error('Sending too fast'), { code: 'RATE_LIMITED', statusCode: 429 });
      }
      const input = z
        .object({
          roomId: z.string().min(1),
          content: z.string().max(2000).optional(),
          messageType: z.enum(['text', 'image', 'audio', 'video', 'file']).optional(),
          mediaUrl: z.string().url().max(1000).optional(),
          clientId: z.string().min(1).max(80).optional(),
        })
        .parse(payload);
      ackOk(ack, await roomService.sendRoomMessage(input.roomId, userId(), input));
    } catch (err) {
      ackError(ack, err);
    }
  });

  socket.on('room:invite', async (payload: unknown, ack?: Ack) => {
    try {
      if (!inviteLimiter.consume(`invite:${socket.id}`)) {
        throw Object.assign(new Error('Too many invites'), { code: 'RATE_LIMITED', statusCode: 429 });
      }
      const { roomId, userIds } = z
        .object({ roomId: z.string().min(1), userIds: z.array(z.string().min(1)).min(1).max(30) })
        .parse(payload);
      ackOk(ack, await roomService.invite(roomId, userId(), userIds));
    } catch (err) {
      ackError(ack, err);
    }
  });

  socket.on('room:request-sync', async (payload: unknown, ack?: Ack) => {
    try {
      const { roomId } = z.object({ roomId: z.string().min(1) }).parse(payload);
      const playback = await roomService.playbackSnapshot(roomId);
      socket.emit('playback:sync', playback);
      ackOk(ack, playback);
    } catch (err) {
      ackError(ack, err);
    }
  });

  socket.on('room:typing', async (payload: unknown) => {
    try {
      const { roomId } = z.object({ roomId: z.string().min(1) }).parse(payload);
      if (!userRooms.get(userId())?.has(roomId)) return;
      socket.to(watchRoom(roomId)).emit('room:typing', {
        roomId,
        userId: userId(),
        username: socket.data.username,
      });
    } catch {
      /* best effort */
    }
  });

  socket.on('room:reaction-typing', () => {
    /* reserved */
  });

  socket.on('disconnect', () => {
    const rooms = userRooms.get(userId()) ?? new Set<string>();
    for (const roomId of rooms) {
      trackLeave(userId(), socket.id, roomId);
      emitToRoom(roomId, 'room:presence', { roomId, userId: userId(), online: false });
      if ((roomSockets.get(roomId)?.size ?? 0) === 0) scheduleEmptyClose(io, roomId);
    }
    userRooms.delete(userId());
  });
}
