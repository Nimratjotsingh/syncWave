import type { QueryClient } from '@tanstack/react-query';
import type { Socket } from 'socket.io-client';
import { qk } from '../api/queryClient';
import { useRoomStore } from '../store/roomStore';
import { useMiniPlayerStore } from '../store/miniPlayerStore';
import type { LiveReaction, Message, Playback, QueueItem, Room, RoomMember } from '../types';

type MessagePage = { items: Message[]; nextCursor?: string | null };

/**
 * Single subscription point for every server event. Keeping it in one module
 * means screens never create their own socket listeners (which would multiply
 * handlers on every mount).
 */
export function attachEventBridge(socket: Socket, client: QueryClient): () => void {
  const on = <T>(event: string, handler: (payload: T) => void) => {
    socket.on(event, handler as (...args: unknown[]) => void);
    return () => socket.off(event, handler as (...args: unknown[]) => void);
  };

  const cleanups: (() => void)[] = [];

  /* ----------------------------- connection ----------------------------- */
  socket.on('connect', () => {
    useRoomStore.getState().setSyncQuality('synced');
    void client.invalidateQueries({ queryKey: ['conversations'] });
    void client.invalidateQueries({ queryKey: ['rooms'] });
  });
  socket.on('disconnect', () => {
    useRoomStore.getState().setSyncQuality('offline');
    useMiniPlayerStore.getState().update({ syncQuality: 'offline' });
  });
  socket.io.on('reconnect_attempt', () => {
    useRoomStore.getState().setSyncQuality('reconnecting');
  });

  /* -------------------------------- chat -------------------------------- */
  cleanups.push(
    on<Message>('message:new', (message) => {
      const conversationId = message.conversationId;
      client.setQueryData<{ items: Message[]; nextCursor?: string | null }>(
        qk.messages(conversationId),
        (current: MessagePage | undefined) => {
          if (!current) return current;
          if (current.items.some((m: Message) => m.id === message.id)) return current;
          return { ...current, items: [...current.items, message] };
        },
      );
      void client.invalidateQueries({ queryKey: qk.conversations() });
      void client.invalidateQueries({ queryKey: qk.conversation(conversationId) });
    }),
  );

  cleanups.push(
    on<Message>('message:edit', (message) => {
      client.setQueryData<{ items: Message[]; nextCursor?: string | null }>(
        qk.messages(message.conversationId),
        (current: MessagePage | undefined) =>
          current
            ? { ...current, items: current.items.map((m: Message) => (m.id === message.id ? message : m)) }
            : current,
      );
    }),
  );

  cleanups.push(
    on<{ messageId: string; conversationId: string; scope: 'me' | 'everyone' }>('message:delete', (payload) => {
      client.setQueryData<{ items: Message[]; nextCursor?: string | null }>(
        qk.messages(payload.conversationId),
        (current: MessagePage | undefined) =>
          current
            ? {
                ...current,
                items: current.items.map((m: Message) =>
                  m.id === payload.messageId ? { ...m, content: '', deleted: true, mediaUrl: null } : m,
                ),
              }
            : current,
      );
    }),
  );

  cleanups.push(
    on<{ messageId: string; conversationId: string; reactions: Message['reactions'] }>(
      'message:reaction',
      (payload) => {
        client.setQueryData<{ items: Message[]; nextCursor?: string | null }>(
          qk.messages(payload.conversationId),
          (current: MessagePage | undefined) =>
            current
              ? {
                  ...current,
                  items: current.items.map((m: Message) =>
                    m.id === payload.messageId ? { ...m, reactions: payload.reactions } : m,
                  ),
                }
              : current,
        );
      },
    ),
  );

  cleanups.push(
    on<{ conversationId: string }>('message:read', () => {
      void client.invalidateQueries({ queryKey: qk.conversations() });
    }),
  );

  cleanups.push(
    on<{ conversationId: string; userId?: string; username?: string }>('typing:start', (payload) => {
      if (!payload.userId) return;
      useRoomStore.getState().setTyping(payload.userId, payload.username ?? '');
    }),
  );

  cleanups.push(
    on<{ roomId: string; userId: string; username: string }>('room:typing', (payload) => {
      if (payload.roomId !== useRoomStore.getState().roomId) return;
      useRoomStore.getState().setTyping(payload.userId, payload.username);
    }),
  );

  cleanups.push(
    on<{ event: string; queue: QueueItem[]; roomId: string }>('queue:update', (payload) => {
      useRoomStore.getState().applyQueueEvent(payload.event, payload as unknown as Record<string, unknown>);
    }),
  );

  /* -------------------------------- rooms ------------------------------- */
  cleanups.push(
    on<{ roomId: string; member: RoomMember; participantCount?: number }>('room:member-joined', (payload) => {
      if (payload.roomId !== useRoomStore.getState().roomId) return;
      if (payload.member) useRoomStore.getState().addMember(payload.member);
      if (typeof payload.participantCount === 'number') {
        useRoomStore.getState().setParticipantCount(payload.participantCount);
      }
      void client.invalidateQueries({ queryKey: qk.room(payload.roomId) });
    }),
  );

  cleanups.push(
    on<{ roomId: string; userId: string; participantCount?: number }>('room:member-left', (payload) => {
      if (payload.roomId !== useRoomStore.getState().roomId) return;
      useRoomStore.getState().removeMember(payload.userId);
      if (typeof payload.participantCount === 'number') {
        useRoomStore.getState().setParticipantCount(payload.participantCount);
      }
    }),
  );

  cleanups.push(
    on<{ roomId: string; userId: string; online: boolean }>('room:presence', (payload) => {
      if (payload.roomId !== useRoomStore.getState().roomId) return;
      useRoomStore.getState().setPresence(payload.userId, payload.online);
    }),
  );

  cleanups.push(
    on<{ roomId: string; room?: Room; participantCount?: number }>('room:updated', (payload) => {
      if (payload.room) useRoomStore.getState().setRoom({ ...payload.room, queue: useRoomStore.getState().queue });
      else if (typeof payload.participantCount === 'number') {
        useRoomStore.getState().setParticipantCount(payload.participantCount);
      }
      void client.invalidateQueries({ queryKey: qk.room(payload.roomId) });
    }),
  );

  cleanups.push(
    on<{ roomId: string }>('room:ended', (payload) => {
      if (payload.roomId === useRoomStore.getState().roomId) {
        useRoomStore.getState().setSyncQuality('offline');
      }
      useMiniPlayerStore.getState().close();
      void client.invalidateQueries({ queryKey: qk.roomsMine });
    }),
  );

  /* ------------------------------ playback ------------------------------ */
  cleanups.push(
    on<Playback>('playback:sync', (playback) => {
      useRoomStore.getState().setPlayback(playback);
      const mini = useMiniPlayerStore.getState();
      if (mini.visible && mini.roomId === useRoomStore.getState().roomId) mini.applyPlayback(playback);
    }),
  );

  cleanups.push(
    on<Playback>('playback:state-update', (playback) => {
      useRoomStore.getState().setPlayback(playback);
    }),
  );

  cleanups.push(
    on<{ roomId: string; media: never; playback: Playback }>('playback:media-change', (payload) => {
      useRoomStore.getState().setPlayback(payload.playback);
      const mini = useMiniPlayerStore.getState();
      if (mini.visible) {
        mini.applyPlayback(payload.playback);
        mini.update({ media: payload.media });
      }
      void client.invalidateQueries({ queryKey: qk.queue(payload.roomId) });
      void client.invalidateQueries({ queryKey: qk.room(payload.roomId) });
    }),
  );

  /* ----------------------------- reactions ------------------------------ */
  cleanups.push(
    on<{
      roomId: string;
      reactionId: string;
      emoji: string;
      userId: string;
      user?: { displayName?: string; avatar?: string };
      createdAt: string;
      burst?: boolean;
      burstCount?: number;
    }>('reaction:new', (payload) => {
      if (payload.roomId !== useRoomStore.getState().roomId) return;
      const count = payload.burst ? Math.min(payload.burstCount ?? 3, 6) : 1;
      for (let i = 0; i < count; i += 1) {
        const reaction: LiveReaction = {
          id: `${payload.reactionId}-${i}`,
          emoji: payload.emoji,
          userId: payload.userId,
          displayName: payload.user?.displayName,
          avatar: payload.user?.avatar,
          createdAt: Date.now(),
        };
        useRoomStore.getState().addReaction(reaction);
      }
    }),
  );

  cleanups.push(
    on<{ roomId: string }>('queue:next', (payload) => {
      void client.invalidateQueries({ queryKey: qk.queue(payload.roomId) });
      void client.invalidateQueries({ queryKey: qk.room(payload.roomId) });
    }),
  );

  cleanups.push(
    on<{ type: 'friend_request' | 'room_invite' }>('notification:new', () => {
      void client.invalidateQueries({ queryKey: qk.notifications });
      void client.invalidateQueries({ queryKey: qk.notificationsUnread });
    }),
  );

  cleanups.push(
    on<{ requestId: string; status: string }>('friend:request-responded', () => {
      void client.invalidateQueries({ queryKey: qk.friends });
      void client.invalidateQueries({ queryKey: qk.friendRequests });
      void client.invalidateQueries({ queryKey: qk.conversations() });
    }),
  );

  cleanups.push(
    on<{ userId: string; online: boolean }>('user:online', (payload) => {
      client.setQueriesData<{ items: unknown[] }>(
        { queryKey: qk.friends },
        (current: { items: unknown[] } | undefined) => {
          if (!current?.items) return current;
          return {
            items: current.items.map((f: unknown) =>
              (f as { id: string }).id === payload.userId ? { ...(f as object), isOnline: true } : f,
            ),
          };
        },
      );
    }),
  );

  cleanups.push(
    on<{ userId: string }>('user:offline', (payload) => {
      client.setQueriesData<{ items: unknown[] }>({ queryKey: qk.friends }, (current: { items: unknown[] } | undefined) => {
        if (!current?.items) return current;
        return {
          items: current.items.map((f: unknown) =>
            (f as { id: string }).id === payload.userId ? { ...(f as object), isOnline: false } : f,
          ),
        };
      });
      useRoomStore.getState().setPresence(payload.userId, false);
    }),
  );

  return () => {
    cleanups.forEach((fn) => fn());
    socket.off('connect');
    socket.off('disconnect');
    socket.io.off('reconnect_attempt');
  };
}
