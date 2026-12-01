import type { Server, Socket } from 'socket.io';

export interface SocketData {
  userId: string;
  username: string;
  voiceMuted: boolean;
  connectedAt: number;
}

export type AppSocket = Socket<Record<string, unknown>, Record<string, unknown>, Record<string, unknown>, Partial<SocketData>>;
export type AppServer = Server;

export interface AckPayload<T = unknown> {
  ok: boolean;
  data?: T;
  error?: { code: string; message: string };
}

export type Ack<T = unknown> = (payload: AckPayload<T>) => void;

/** Every acknowledgement has a stable shape so clients can branch once. */
export function ackOk<T>(ack: Ack<T> | undefined, data?: T): void {
  ack?.({ ok: true, data });
}

export function ackError(ack: Ack | undefined, error: unknown): void {
  const e = error as { code?: string; message?: string; expose?: boolean; statusCode?: number };
  const isExposed = e?.expose !== false && (e?.statusCode ?? 500) < 500;
  ack?.({
    ok: false,
    error: {
      code: e?.code ?? 'INTERNAL',
      message: isExposed && e?.message ? e.message : 'Request failed',
    },
  });
}

export function requireSocketUser(socket: AppSocket): string {
  const userId = socket.data.userId;
  if (!userId) throw Object.assign(new Error('Authentication required'), { code: 'UNAUTHORIZED', statusCode: 401 });
  return userId;
}
