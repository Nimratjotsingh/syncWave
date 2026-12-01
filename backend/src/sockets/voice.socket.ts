import type { RemoteSocket, Server, Socket } from 'socket.io';
import { z } from 'zod';
import { SocketRateLimiter } from '../middleware/rateLimit';
import { WatchRoom } from '../models/WatchRoom';
import { User } from '../models/User';
import { memberRole } from '../services/roomAccess';
import { ackError, ackOk, requireSocketUser, type Ack } from './context';

/**
 * Voice rooms use peer-to-peer WebRTC with this socket channel as signaling.
 * Media never touches the server. TURN credentials are issued by the client's
 * environment (see docs/VOICE.md); without TURN, connections work on most
 * networks but can fail behind symmetric NAT.
 */
const voiceRoom = (roomId: string) => `voice:${roomId}`;
const signalLimiter = new SocketRateLimiter(80, 10_000);

interface VoiceMember {
  userId: string;
  socketId: string;
  username: string;
  displayName?: string;
  avatar?: string;
  muted: boolean;
  joinedAt: number;
}

async function membersOf(io: Server, roomId: string): Promise<VoiceMember[]> {
  const sockets = await io.in(voiceRoom(roomId)).fetchSockets();
  return sockets.map((s: RemoteSocket<Record<string, unknown>, Record<string, unknown>>) => ({
    userId: String(s.data.userId ?? ''),
    socketId: s.id,
    username: String(s.data.username ?? ''),
    muted: Boolean(s.data.voiceMuted),
    displayName: (s.data.voiceDisplayName as string) ?? undefined,
    avatar: (s.data.voiceAvatar as string) ?? undefined,
    joinedAt: Number(s.data.voiceJoinedAt ?? Date.now()),
  }));
}

async function assertRoomMember(roomId: string, userId: string) {
  const room = await WatchRoom.findOne({ _id: roomId, endedAt: null }).select('members ownerId');
  if (!room) throw Object.assign(new Error('Room not found'), { code: 'NOT_FOUND', statusCode: 404 });
  if (!memberRole(room as never, userId)) {
    throw Object.assign(new Error('Join the room first'), { code: 'FORBIDDEN', statusCode: 403 });
  }
}

const roomRef = z.object({ roomId: z.string().min(1) });
const signal = z.object({
  roomId: z.string().min(1),
  targetUserId: z.string().min(1),
  sdp: z.any().optional(),
  candidate: z.any().optional(),
});

export function registerVoiceHandlers(io: Server, socket: Socket): void {
  socket.on('voice:join', async (payload: unknown, ack?: Ack) => {
    try {
      const userId = requireSocketUser(socket as never);
      const { roomId } = roomRef.parse(payload);
      await assertRoomMember(roomId, userId);
      const user = await User.findById(userId).select('username displayName avatar').lean();
      await socket.join(voiceRoom(roomId));
      socket.data.voiceMuted = true; // microphones are always opt-in
      socket.data.voiceJoinedAt = Date.now();
      socket.data.voiceDisplayName = user?.displayName;
      socket.data.voiceAvatar = user?.avatar;

      const members = await membersOf(io, roomId);
      socket.to(voiceRoom(roomId)).emit('voice:participant-joined', {
        roomId,
        member: members.find((m) => m.socketId === socket.id),
        members,
      });
      ackOk(ack, { members, muted: true });
    } catch (err) {
      ackError(ack, err);
    }
  });

  socket.on('voice:leave', async (payload: unknown, ack?: Ack) => {
    try {
      const userId = requireSocketUser(socket as never);
      const { roomId } = roomRef.parse(payload);
      await socket.leave(voiceRoom(roomId));
      const members = await membersOf(io, roomId);
      io.to(voiceRoom(roomId)).emit('voice:participant-left', { roomId, userId, members });
      ackOk(ack, { left: true });
    } catch (err) {
      ackError(ack, err);
    }
  });

  socket.on('voice:offer', async (payload: unknown, ack?: Ack) => {
    try {
      const userId = requireSocketUser(socket as never);
      if (!signalLimiter.consume(`voice:${socket.id}`)) throw new Error('rate limited');
      const input = signal.parse(payload);
      await assertRoomMember(input.roomId, userId);
      await assertRoomMember(input.roomId, input.targetUserId);
      io.to(`user:${input.targetUserId}`).emit('voice:offer', {
        roomId: input.roomId,
        fromUserId: userId,
        fromSocketId: socket.id,
        sdp: input.sdp,
      });
      ackOk(ack, { relayed: true });
    } catch (err) {
      ackError(ack, err);
    }
  });

  socket.on('voice:answer', async (payload: unknown, ack?: Ack) => {
    try {
      const userId = requireSocketUser(socket as never);
      if (!signalLimiter.consume(`voice:${socket.id}`)) throw new Error('rate limited');
      const input = signal.parse(payload);
      await assertRoomMember(input.roomId, userId);
      io.to(`user:${input.targetUserId}`).emit('voice:answer', {
        roomId: input.roomId,
        fromUserId: userId,
        sdp: input.sdp,
      });
      ackOk(ack, { relayed: true });
    } catch (err) {
      ackError(ack, err);
    }
  });

  socket.on('voice:ice-candidate', async (payload: unknown, ack?: Ack) => {
    try {
      const userId = requireSocketUser(socket as never);
      if (!signalLimiter.consume(`voice:${socket.id}`)) throw new Error('rate limited');
      const input = signal.parse(payload);
      await assertRoomMember(input.roomId, userId);
      io.to(`user:${input.targetUserId}`).emit('voice:ice-candidate', {
        roomId: input.roomId,
        fromUserId: userId,
        candidate: input.candidate,
      });
      ackOk(ack, { relayed: true });
    } catch (err) {
      ackError(ack, err);
    }
  });

  const setMuted = (muted: boolean) => async (payload: unknown, ack?: Ack) => {
    try {
      const userId = requireSocketUser(socket as never);
      const { roomId } = roomRef.parse(payload);
      socket.data.voiceMuted = muted;
      io.to(voiceRoom(roomId)).emit(muted ? 'voice:mute' : 'voice:unmute', { roomId, userId });
      ackOk(ack, { muted });
    } catch (err) {
      ackError(ack, err);
    }
  };

  socket.on('voice:mute', setMuted(true));
  socket.on('voice:unmute', setMuted(false));

  socket.on('disconnect', async () => {
    try {
      const userId = socket.data.userId;
      if (!userId) return;
      for (const room of socket.rooms) {
        if (!room.startsWith('voice:')) continue;
        const roomId = room.slice(6);
        const members = await membersOf(io, roomId);
        io.to(voiceRoom(roomId)).emit('voice:participant-left', { roomId, userId, members });
      }
    } catch {
      /* best effort */
    }
  });
}
