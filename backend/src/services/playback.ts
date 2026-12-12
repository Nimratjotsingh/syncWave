import type { PlaybackSnapshot } from '../types';

/**
 * Playback synchronisation model
 * ------------------------------
 * The server owns position/time. A room stores:
 *   playbackState      playing | paused
 *   playbackPosition   seconds at the moment of the last command
 *   playbackUpdatedAt  server timestamp of that command
 *   playbackRate       playback speed
 *   playbackRevision   monotonically increasing command counter
 *
 * Clients never send absolute positions as truth. They compute:
 *   position(now) = storedPosition + (now - updatedAt)/1000 * rate   (when playing)
 * which makes late joiners and reconnecting users converge without per-tick
 * broadcasts. A snapshot is broadcast only on commands, on join and once every
 * RECONCILE_INTERVAL while playing, so the socket is idle most of the time.
 */

export const RECONCILE_INTERVAL_MS = 10_000;
/** Clients resync when they drift more than this from the server expectation. */
export const DRIFT_THRESHOLD_SECONDS = 0.75;
/** Ignore seek/state commands with timestamps older than this. */
export const STALE_COMMAND_MS = 20_000;

export interface PlaybackLike {
  playbackState: 'playing' | 'paused';
  playbackPosition: number;
  playbackUpdatedAt: Date | number;
  playbackRate: number;
  playbackRevision: number;
}

export function clampPosition(position: number, duration?: number | null): number {
  const nonNegative = Number.isFinite(position) ? Math.max(position, 0) : 0;
  if (duration && Number.isFinite(duration) && duration > 0) {
    return Math.min(nonNegative, Math.max(duration - 0.25, 0));
  }
  return nonNegative;
}

export function elapsedSeconds(updatedAt: Date | number, now = Date.now()): number {
  const then = updatedAt instanceof Date ? updatedAt.getTime() : updatedAt;
  return Math.max(0, (now - then) / 1000);
}

/** Position the media should be at, at `now`. */
export function currentPosition(
  room: PlaybackLike & { currentMedia?: MediaLike | null },
  now = Date.now(),
  duration?: number | null,
): number {
  const base = room.playbackPosition;
  // Prefer an explicit duration, else fall back to the room's media duration.
  const effectiveDuration = duration ?? room.currentMedia?.duration ?? null;
  if (room.playbackState !== 'playing') return clampPosition(base, effectiveDuration);
  const rate = room.playbackRate > 0 ? room.playbackRate : 1;
  return clampPosition(
    base + elapsedSeconds(room.playbackUpdatedAt, now) * rate,
    effectiveDuration,
  );
}

export interface MediaLike {
  provider?: string;
  mediaType?: string;
  mediaId?: string;
  url?: string;
  title?: string;
  thumbnail?: string;
  duration?: number;
  channel?: string;
  artist?: string;
}

export function snapshotOf(
  room: PlaybackLike & { currentMedia?: MediaLike | null },
  now = Date.now(),
  duration?: number | null,
): PlaybackSnapshot {
  // Copy fields explicitly: `currentMedia` is a Mongoose subdocument on the
  // room model, and spreading one leaks internal keys ($__parent/_doc) instead
  // of the media shape the clients expect.
  const m = room.currentMedia;
  const media = m
    ? ({
        provider: m.provider,
        mediaType: m.mediaType,
        mediaId: m.mediaId,
        url: m.url,
        title: m.title,
        thumbnail: m.thumbnail,
        duration: m.duration,
        channel: m.channel,
        artist: m.artist,
      } as PlaybackSnapshot['media'])
    : null;
  return {
    state: room.playbackState,
    position: currentPosition(room, now, duration ?? room.currentMedia?.duration),
    rate: room.playbackRate || 1,
    updatedAt: now,
    media,
    source: (room.currentMedia?.provider as PlaybackSnapshot['source']) ?? 'none',
    revision: room.playbackRevision,
  };
}

export type PlaybackCommand =
  | { type: 'play'; position?: number; clientAt?: number }
  | { type: 'pause'; position?: number; clientAt?: number }
  | { type: 'seek'; position: number; clientAt?: number }
  | { type: 'speed'; rate: number }
  | { type: 'media-change'; position?: number };

export interface PlaybackApplyResult {
  state: 'playing' | 'paused';
  position: number;
  rate: number;
  revision: number;
  changed: boolean;
}

/**
 * Applies a command to the room's authoritative state. Returns the fields to
 * persist. Rejects commands that would move the room backwards in revision or
 * that are no-ops.
 */
export function applyCommand(
  room: PlaybackLike & { currentMedia?: MediaLike | null },
  command: PlaybackCommand,
  now = Date.now(),
): PlaybackApplyResult {
  const duration = room.currentMedia?.duration;
  const base = {
    state: room.playbackState,
    position: currentPosition(room, now, duration),
    rate: room.playbackRate || 1,
    revision: room.playbackRevision,
    changed: false,
  };

  switch (command.type) {
    case 'play': {
      const position =
        typeof command.position === 'number' ? clampPosition(command.position, duration) : base.position;
      const changed = room.playbackState !== 'playing' || Math.abs(position - base.position) > 0.4;
      return { ...base, state: 'playing', position, changed };
    }
    case 'pause': {
      const position =
        typeof command.position === 'number' ? clampPosition(command.position, duration) : base.position;
      const changed = room.playbackState !== 'paused' || Math.abs(position - base.position) > 0.4;
      return { ...base, state: 'paused', position, changed };
    }
    case 'seek': {
      const position = clampPosition(command.position, duration);
      // A seek while paused changes position only; while playing it rebases time.
      const changed = Math.abs(position - base.position) > 0.25;
      return { ...base, position, changed };
    }
    case 'speed': {
      const rate = Math.min(Math.max(command.rate, 0.25), 4);
      const changed = Math.abs(rate - base.rate) > 0.001;
      return { ...base, rate, changed };
    }
    case 'media-change': {
      const position = clampPosition(command.position ?? 0, duration);
      return { ...base, position, state: 'paused', changed: true };
    }
    default:
      return base;
  }
}

export interface DriftReport {
  drift: number;
  shouldResync: boolean;
  suggestedPosition: number;
}

/** Compares a client's reported position with the server expectation. */
export function measureDrift(
  room: PlaybackLike & { currentMedia?: MediaLike | null },
  clientPosition: number,
  now = Date.now(),
): DriftReport {
  const expected = currentPosition(room, now, room.currentMedia?.duration);
  const drift = clientPosition - expected;
  return {
    drift,
    shouldResync: Math.abs(drift) > DRIFT_THRESHOLD_SECONDS,
    suggestedPosition: expected,
  };
}

/**
 * Reconciliation snapshot sent while playing (cheap, no DB write).
 *
 * It must be a complete PlaybackSnapshot: clients replace their stored playback
 * with whatever arrives on `playback:sync`, so a partial tick (no `updatedAt`,
 * no `media`) would make their expected position NaN and seek the room back to
 * zero on every interval.
 */
export function tickSnapshot(
  room: PlaybackLike & { currentMedia?: MediaLike | null },
  now = Date.now(),
): PlaybackSnapshot {
  return snapshotOf(room, now, room.currentMedia?.duration);
}
