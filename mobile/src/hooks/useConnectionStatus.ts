import { useEffect, useState } from 'react';
import { getSocket } from '../realtime/socket';

export type ConnectionStatus = 'connected' | 'reconnecting' | 'offline';

/** Live socket connectivity, including the reconnect window after a drop. */
export function useConnectionStatus(): ConnectionStatus {
  const [status, setStatus] = useState<ConnectionStatus>(() =>
    getSocket()?.connected ? 'connected' : 'offline',
  );

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    const sync = () => setStatus(socket.connected ? 'connected' : 'offline');
    const attempting = () => setStatus('reconnecting');

    socket.on('connect', sync);
    socket.on('disconnect', sync);
    socket.io.on('reconnect_attempt', attempting);
    socket.on('connect_error', attempting);
    sync();

    return () => {
      socket.off('connect', sync);
      socket.off('disconnect', sync);
      socket.io.off('reconnect_attempt', attempting);
      socket.off('connect_error', attempting);
    };
  }, []);

  return status;
}
