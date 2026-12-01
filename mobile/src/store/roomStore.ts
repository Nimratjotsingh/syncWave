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
      onlineIds: (room.members ?? []).map((m) => m.userId),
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
    set({ room, members: room.members ?? get().members });
  },

  setPlayback(playback) {
    set({ playback, lastSyncAt: Date.now(), syncQuality: 'synced' });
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
    if (get().members.some((m) => m.userId === member.userId)) return;
    set({ members: [...get().members, member] });
  },

  removeMember(userId) {
    set({
      members: get().members.filter((m) => m.userId !== userId),
      onlineIds: get().onlineIds.filter((id) => id !== userId),
    });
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
