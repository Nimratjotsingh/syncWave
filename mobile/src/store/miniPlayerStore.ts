import { create } from 'zustand';
import type { MediaItem, Playback } from '../types';

interface MiniPlayerState {
  roomId: string | null;
  roomName: string;
  media: MediaItem | null;
  visible: boolean;
  playing: boolean;
  /** Position (seconds) at `updatedAt`. */
  position: number;
  rate: number;
  updatedAt: number;
  expanded: boolean;
  syncQuality: 'synced' | 'drifting' | 'offline';

  open: (input: { roomId: string; roomName: string; media: MediaItem | null; playback?: Playback | null }) => void;
  update: (patch: Partial<Pick<MiniPlayerState, 'media' | 'playing' | 'position' | 'rate' | 'updatedAt' | 'roomName' | 'syncQuality'>>) => void;
  applyPlayback: (playback: Playback) => void;
  close: () => void;
  setVisible: (visible: boolean) => void;
  setExpanded: (expanded: boolean) => void;
  togglePlay: () => boolean;
}

export const useMiniPlayerStore = create<MiniPlayerState>((set, get) => ({
  roomId: null,
  roomName: '',
  media: null,
  visible: false,
  playing: false,
  position: 0,
  rate: 1,
  updatedAt: Date.now(),
  expanded: false,
  syncQuality: 'offline',

  open({ roomId, roomName, media, playback }) {
    set({
      roomId,
      roomName,
      media: media ?? playback?.media ?? null,
      visible: true,
      expanded: false,
      playing: playback ? playback.state === 'playing' : get().playing,
      position: playback ? playback.position : get().position,
      rate: playback?.rate ?? 1,
      updatedAt: playback?.updatedAt ?? Date.now(),
      syncQuality: playback ? 'synced' : get().syncQuality,
    });
  },

  update(patch) {
    set(patch);
  },

  applyPlayback(playback) {
    set({
      playing: playback.state === 'playing',
      position: playback.position,
      rate: playback.rate,
      updatedAt: Number.isFinite(playback.updatedAt) ? playback.updatedAt : Date.now(),
      media: Object.prototype.hasOwnProperty.call(playback, 'media')
        ? (playback.media ?? null)
        : get().media,
      syncQuality: 'synced',
    });
  },

  close() {
    set({ visible: false, expanded: false, roomId: null, media: null, playing: false, position: 0 });
  },

  setVisible(visible) {
    set({ visible });
  },

  setExpanded(expanded) {
    set({ expanded });
  },

  /** Returns the new local playing state so callers can optimistically emit. */
  togglePlay() {
    const state = get();
    const now = Date.now();
    const position = state.playing
      ? state.position + ((now - state.updatedAt) / 1000) * (state.rate || 1)
      : state.position;
    const next = !state.playing;
    set({ playing: next, position, updatedAt: now });
    return next;
  },
}));

/** Position derived from the last server snapshot plus local elapsed time. */
export function miniPlayerPosition(state: {
  playing: boolean;
  position: number;
  rate: number;
  updatedAt: number;
}, now = Date.now()): number {
  if (!state.playing) return Math.max(0, state.position);
  const position = state.position + ((now - state.updatedAt) / 1000) * (state.rate || 1);
  return Number.isFinite(position) ? Math.max(0, position) : Math.max(0, state.position);
}
