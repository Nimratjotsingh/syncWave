import { io, type Socket } from 'socket.io-client';
import { SOCKET_URL } from '../lib/config';

let socket: Socket | null = null;
let currentToken: string | null = null;
let listeners = new Set<() => void>();

function notify() {
  listeners.forEach((fn) => fn());
}

export function connectSocket(token: string): Socket {
  if (socket?.connected && currentToken === token) return socket;
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
  currentToken = token;
  socket = io(SOCKET_URL, {
    auth: { token },
    transports: ['websocket'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 800,
    reconnectionDelayMax: 8_000,
    timeout: 12_000,
    // Recovers rooms and missed events after a short drop without a full resync.
    // (Server enables connectionStateRecovery.)
  });
  socket.on('connect', () => notify());
  socket.on('disconnect', () => notify());
  return socket;
}

export function updateSocketToken(token: string): void {
  currentToken = token;
  if (socket) {
    socket.auth = { token };
    if (!socket.connected) socket.connect();
  }
}

export function disconnectSocket(): void {
  socket?.removeAllListeners();
  socket?.disconnect();
  socket = null;
  currentToken = null;
  notify();
}

export function getSocket(): Socket | null {
  return socket;
}

export function isSocketConnected(): boolean {
  return Boolean(socket?.connected);
}

/** Subscribe to connection state changes (used by sync badges). */
export function subscribeConnection(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

type AckResponse<T> = { ok: boolean; data?: T; error?: { code: string; message: string } };

/**
 * Emits with an acknowledgement and a client-side timeout so a lost packet
 * fails fast instead of hanging a UI spinner forever.
 */
export function socketRequest<T>(
  event: string,
  payload: unknown = {},
  timeoutMs = 8_000,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const active = getSocket();
    if (!active) {
      reject(new Error('Not connected'));
      return;
    }
    active.timeout(timeoutMs).emit(event, payload, (err: Error | null, response: AckResponse<T>) => {
      if (err) {
        const timeout = new Error('The server did not respond. Retrying…') as Error & { code?: string };
        timeout.code = 'TIMEOUT';
        reject(timeout);
        return;
      }
      if (!response?.ok) {
        reject(new Error(response?.error?.message ?? 'Request failed'));
        return;
      }
      resolve(response.data as T);
    });
  });
}

/** Fire-and-forget emits (typing indicators, presence beacons). */
export function socketEmit(event: string, payload: unknown = {}): void {
  getSocket()?.emit(event, payload);
}
