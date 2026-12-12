import { useCallback, useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { roomApi, type PlaybackState } from '../api/endpoints';
import { qk } from '../api/queryClient';
import { getSocket, socketRequest } from '../realtime/socket';
import { useMiniPlayerStore } from '../store/miniPlayerStore';
import { useRoomStore } from '../store/roomStore';
import type { Playback, Room } from '../types';

export type SeekHandler = (position: number) => void;

/**
 * Joins the room's socket channel, keeps the authoritative playback snapshot in
 * the store, and gives the screen typed control functions. Late joiners are
 * synchronised by the server snapshot returned from `room:join`.
 */
export function useRoomSync(roomId?: string) {
  const room = useRoomStore((s) => s.room);
  const playback = useRoomStore((s) => s.playback);
  const queue = useRoomStore((s) => s.queue);
  const members = useRoomStore((s) => s.members);
  const syncQuality = useRoomStore((s) => s.syncQuality);
  const reactions = useRoomStore((s) => s.reactions);
  const joinedRef = useRef<string | null>(null);

  const roomQuery = useQuery({
    queryKey: qk.room(roomId ?? 'none'),
    queryFn: () => roomApi.get(roomId as string),
    enabled: Boolean(roomId),
    staleTime: 10_000,
  });

  useEffect(() => {
    if (!roomId) return;
    const socket = getSocket();
    if (!socket) return;

    let cancelled = false;
    const join = async () => {
      try {
        const snapshot = await socketRequest<{
          room: Room;
          playback: Playback;
          serverTime: number;
        }>('room:join', { roomId });
        if (cancelled) return;
        joinedRef.current = roomId;
        useRoomStore.getState().enterRoom({ ...snapshot.room, playback: snapshot.playback });
        useRoomStore.getState().setSyncQuality('synced');
      } catch {
        useRoomStore.getState().setSyncQuality('offline');
      }
    };

    if (socket.connected) void join();
    socket.on('connect', join);
    return () => {
      cancelled = true;
      socket.off('connect', join);
      if (joinedRef.current === roomId) {
        void socketRequest('room:leave', { roomId, keepMembership: true }).catch(() => undefined);
        joinedRef.current = null;
      }
    };
  }, [roomId]);

  useEffect(() => {
    const data = roomQuery.data;
    if (!data) return;
    const current = useRoomStore.getState().room;
    if (!current || current.id !== data.id) {
      useRoomStore.getState().enterRoom(data);
      return;
    }
    // Same room refetched: refresh members and the participant count without
    // replacing the live playback snapshot we are syncing against.
    useRoomStore.getState().setRoom({
      ...current,
      ...data,
      playback: current.playback ?? data.playback,
      queue: data.queue ?? current.queue,
    });
  }, [roomQuery.data]);

  /**
   * Playback commands go over the socket for latency, but the same commands
   * exist on REST. Falling back when the socket is down (for example while it
   * reconnects) keeps the room playable instead of failing with an alert.
   */
  const sendCommand = useCallback(
    async (
      event: string,
      payload: Record<string, unknown>,
      command: Record<string, unknown>,
    ): Promise<Playback> => {
      if (!roomId) throw new Error('No room');
      if (getSocket()?.connected) {
        try {
          const snapshot = await socketRequest<Playback>(event, payload);
          // The server also broadcasts this snapshot, but applying the ack keeps
          // the sender's UI correct even if that broadcast is missed.
          useRoomStore.getState().setPlayback(snapshot);
          return snapshot;
        } catch (err) {
          if ((err as { code?: string }).code !== 'TIMEOUT') throw err;
        }
      }
      const snapshot = await roomApi.control(roomId, command);
      useRoomStore.getState().setPlayback(snapshot);
      return snapshot;
    },
    [roomId],
  );

  const play = useCallback(
    async (position?: number) => {
      await sendCommand('playback:play', { roomId, position }, { type: 'play', position });
    },
    [roomId, sendCommand],
  );

  const pause = useCallback(
    async (position?: number) => {
      await sendCommand('playback:pause', { roomId, position }, { type: 'pause', position });
    },
    [roomId, sendCommand],
  );

  const seek = useCallback(
    async (position: number) => {
      await sendCommand('playback:seek', { roomId, position }, { type: 'seek', position });
    },
    [roomId, sendCommand],
  );

  const changeSpeed = useCallback(
    async (rate: number) => {
      await sendCommand('playback:speed-change', { roomId, rate }, { type: 'speed', rate });
    },
    [roomId, sendCommand],
  );

  const changeMedia = useCallback(async (url: string) => {
    if (!roomId) return;
    await socketRequest('playback:media-change', { roomId, url });
  }, [roomId]);

  const requestState = useCallback(async () => {
    if (!roomId) return null;
    return socketRequest<Playback>('playback:request-state', { roomId });
  }, [roomId]);

  /** Reports drift; the server replies with the authoritative position. */
  const reportPosition = useCallback(
    async (position: number) => {
      if (!roomId) return null;
      const socket = getSocket();
      if (!socket?.connected) return null;
      try {
        return await socketRequest<{
          drift: number;
          shouldResync: boolean;
          suggestedPosition: number;
          revision: number;
        }>('playback:client-position', { roomId, position }, 4000);
      } catch {
        return null;
      }
    },
    [roomId],
  );

  /** Position the video should be at right now, accounting for elapsed time. */
  const expectedPosition = useCallback(
    (now = Date.now()) => {
      if (!playback) return 0;
      const base = Number.isFinite(playback.position) ? Math.max(0, playback.position) : 0;
      if (playback.state !== 'playing' || !Number.isFinite(playback.updatedAt)) return base;
      const position = base + ((now - playback.updatedAt) / 1000) * (playback.rate || 1);
      return Number.isFinite(position) ? Math.max(0, position) : base;
    },
    [playback],
  );

  const minimize = useCallback(() => {
    if (!roomId) return;
    const state = useRoomStore.getState();
    const media = state.playback?.media ?? state.room?.currentMedia ?? null;
    const current = state.playback;
    useMiniPlayerStore.getState().open({
      roomId,
      roomName: state.room?.name ?? 'Watch party',
      media,
      playback: current
        ? { ...current, position: expectedPosition() }
        : null,
    });
  }, [roomId, expectedPosition]);

  return {
    room,
    playback,
    queue,
    members,
    syncQuality,
    reactions,
    loading: roomQuery.isLoading,
    error: roomQuery.error,
    refetch: roomQuery.refetch,
    play,
    pause,
    seek,
    changeSpeed,
    changeMedia,
    requestState,
    reportPosition,
    expectedPosition,
    minimize,
  };
}

export type RoomSync = ReturnType<typeof useRoomSync>;
export type { PlaybackState };
