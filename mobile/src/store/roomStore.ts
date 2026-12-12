import { create } from 'zustand';
import type { LiveReaction, Playback, QueueItem, Room, RoomMember } from '../types';

export type SyncQuality = 'synced' | 'drifting' | 'offline' | 'reconnecting';

interface RoomState {
  roomId: string | null;
  room: Room | null;
  playback: Playback | null;
  queue: QueueItem[];
  members: RoomMember[];
  typing: { userId: string; username: string; at: number }[];
  onlineIds: string[];
  reactions: LiveReaction[];
  syncQuality: SyncQuality;
  lastSyncAt: number;
  voiceMuted: boolean;
  voiceParticipants: { userId: string; username: string; muted: boolean }[];
  voiceConnected: boolean;

  enterRoom: (room: Room) => void;
  leaveRoom: () => void;
  setRoom: (room: Room) => void;
  setPlayback: (playback: Playback) => void;
  setQueue: (queue: QueueItem[]) => void;
  applyQueueEvent: (event: string, payload: Record<string, unknown>) => void;
  setMembers: (members: RoomMember[]) => void;
  addMember: (member: RoomMember) => void;
  removeMember: (userId: string) => void;
  setParticipantCount: (count: number) => void;
  setPresence: (userId: string, online: boolean) => void;
  setTyping: (userId: string, username: string) => void;
  clearTyping: () => void;
  addReaction: (reaction: LiveReaction) => void;
  removeReaction: (id: string) => void;
  setSyncQuality: (quality: SyncQuality) => void;
  markSynced: () => void;
  setVoice: (patch: Partial<Pick<RoomState, 'voiceMuted' | 'voiceConnected' | 'voiceParticipants'>>) => void;
}

export const useRoomStore = create<RoomState>((set, get) => ({
  roomId: null,
  room: null,
  playback: null,
  queue: [],
  members: [],
  typing: [],
  onlineIds: [],
  reactions: [],
  syncQuality: 'offline',
  lastSyncAt: 0,
  voiceMuted: true,
  voiceParticipants: [],
  voiceConnected: false,

  enterRoom(room) {
    set({
      roomId: room.id,
      room,
      members: room.members ?? [],
      // Presence dots come from the server's online flag, not from membership.
      onlineIds: (room.members ?? []).filter((m) => m.isOnline).map((m) => m.userId),
      playback: room.playback ?? null,
      queue: room.queue ?? [],
      reactions: [],
      typing: [],
      lastSyncAt: Date.now(),
    });
  },

  leaveRoom() {
    set({
      roomId: null,
      room: null,
      playback: null,
      queue: [],
      members: [],
      typing: [],
      reactions: [],
      onlineIds: [],
      syncQuality: 'offline',
      voiceConnected: false,
      voiceParticipants: [],
      voiceMuted: true,
    });
  },

  setRoom(room) {
    const members = room.members ?? get().members;
    const memberIds = new Set(members.map((m) => m.userId));
    const onlineIds = get().onlineIds.filter((id) => memberIds.has(id));
    for (const member of members) {
      if (member.isOnline && !onlineIds.includes(member.userId)) onlineIds.push(member.userId);
    }
    set({
      room: { ...room, members, participantCount: members.length },
      members,
      onlineIds,
    });
  },

  setPlayback(playback) {
    // Snapshots can arrive partially (older servers sent reconciliation ticks
    // without `updatedAt` or `media`). Merge them, because replacing the whole
    // object makes expectedPosition() NaN and restarts the video at zero.
    const previous = get().playback;
    const { serverTime } = playback as Playback & { serverTime?: number };
    const updatedAt = Number.isFinite(playback.updatedAt)
      ? playback.updatedAt
      : Number.isFinite(serverTime)
        ? (serverTime as number)
        : Date.now();
    const media = Object.prototype.hasOwnProperty.call(playback, 'media')
      ? (playback.media ?? null)
      : (previous?.media ?? null);
    set({
      playback: { ...(previous ?? ({} as Playback)), ...playback, updatedAt, media },
      lastSyncAt: Date.now(),
      syncQuality: 'synced',
    });
  },

  setQueue(queue) {
    set({ queue });
  },

  applyQueueEvent(event, payload) {
    const roomId = get().roomId;
    if (!roomId || payload.roomId !== roomId) return;
    const queue = payload.queue as QueueItem[] | undefined;
    if (Array.isArray(queue)) {
      set({ queue });
      return;
    }
    if (event === 'queue:remove' && typeof payload.itemId === 'string') {
      set({ queue: get().queue.filter((item) => item.id !== payload.itemId) });
    }
    if (event === 'queue:add' && payload.item) {
      const item = payload.item as QueueItem;
      if (!get().queue.some((q) => q.id === item.id)) set({ queue: [...get().queue, item] });
    }
    if (event === 'queue:clear') set({ queue: [] });
  },

  setMembers(members) {
    set({ members });
  },

  addMember(member) {
    const existing = get().members.find((m) => m.userId === member.userId);
    const members = existing
      ? get().members.map((m) => (m.userId === member.userId ? { ...m, ...member } : m))
      : [...get().members, member];
    const room = get().room;
    // A join event means the member is connected, so the presence dot lights up.
    const isOnline = member.isOnline ?? true;
    // Keep the count bubble and the avatar strip in step with membership.
    set({
      members,
      room: room ? { ...room, members, participantCount: members.length } : room,
      onlineIds:
        isOnline && !get().onlineIds.includes(member.userId)
          ? [...get().onlineIds, member.userId]
          : get().onlineIds,
    });
  },

  removeMember(userId) {
    const members = get().members.filter((m) => m.userId !== userId);
    const room = get().room;
    set({
      members,
      room: room ? { ...room, members, participantCount: members.length } : room,
      onlineIds: get().onlineIds.filter((id) => id !== userId),
    });
  },

  setParticipantCount(count) {
    const room = get().room;
    set({ room: room ? { ...room, participantCount: count } : room });
  },

  setPresence(userId, online) {
    const current = new Set(get().onlineIds);
    if (online) current.add(userId);
    else current.delete(userId);
    set({ onlineIds: [...current] });
  },

  setTyping(userId, username) {
    if (get().typing.some((t) => t.userId === userId)) return;
    set({ typing: [...get().typing.filter((t) => Date.now() - t.at < 5000), { userId, username, at: Date.now() }] });
  },

  clearTyping() {
    set({ typing: [] });
  },

  addReaction(reaction) {
    set({ reactions: [...get().reactions.slice(-40), reaction] });
  },

  removeReaction(id) {
    set({ reactions: get().reactions.filter((r) => r.id !== id) });
  },

  setSyncQuality(quality) {
    set({ syncQuality: quality });
  },

  markSynced() {
    set({ lastSyncAt: Date.now(), syncQuality: 'synced' });
  },

  setVoice(patch) {
    set(patch);
  },
}));
