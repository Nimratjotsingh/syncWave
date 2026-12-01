import type { Server } from 'socket.io';
import { logger } from '../config/logger';

/**
 * A thin facade so REST controllers can broadcast without importing the whole
 * socket bootstrap (avoids circular imports and keeps services testable).
 */
let io: Server | null = null;

export function setSocketServer(server: Server): void {
  io = server;
}

export function getSocketServer(): Server | null {
  return io;
}

export const userRoom = (userId: string) => `user:${userId}`;
export const conversationRoom = (conversationId: string) => `conv:${conversationId}`;
export const watchRoom = (roomId: string) => `room:${roomId}`;

export function emitToUser(userId: string, event: string, payload: unknown): void {
  io?.to(userRoom(userId)).emit(event, payload);
}

export function emitToUsers(userIds: string[], event: string, payload: unknown): void {
  if (!io || userIds.length === 0) return;
  io.to(userIds.map(userRoom)).emit(event, payload);
}

export function emitToRoom(roomId: string, event: string, payload: unknown): void {
  io?.to(watchRoom(roomId)).emit(event, payload);
}

export function emitToConversation(conversationId: string, event: string, payload: unknown): void {
  io?.to(conversationRoom(conversationId)).emit(event, payload);
}

export function emitToRoomExcept(roomId: string, socketId: string, event: string, payload: unknown): void {
  io?.to(watchRoom(roomId)).except(socketId).emit(event, payload);
}

export function logSocketWarning(message: string, meta?: Record<string, unknown>): void {
  logger.warn({ ...meta, socket: true }, message);
}
