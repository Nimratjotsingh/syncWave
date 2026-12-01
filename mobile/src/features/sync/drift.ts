/**
 * Drift policy for room playback.
 *
 * Correcting every small difference makes the video stutter, so a correction
 * only happens when the gap is clearly real: it is large, or it stays above the
 * soft threshold for several samples. After any seek the player's reported
 * position lags for a moment, so a cooldown suppresses further seeks.
 *
 * Pure and time-injected so it can be unit tested without a player or timers.
 */

/** Gap that is always tolerated. */
export const DRIFT_CORRECT = 1.25;
/** Gap that is a missed command rather than jitter: correct on the next sample. */
export const DRIFT_HARD = 3;
/** Consecutive samples above DRIFT_CORRECT before a sustained drift is corrected. */
export const DRIFT_SAMPLES = 3;
/** Minimum gap between corrections, so a seek can settle and buffer. */
export const SEEK_COOLDOWN_MS = 8000;

export type DriftDecision =
  | { action: 'ok'; samples: 0 }
  | { action: 'wait'; reason: 'buffering' | 'settling' | 'sustained'; samples: number }
  | { action: 'correct'; reason: 'hard' | 'sustained'; samples: 0 };

export interface DriftSample {
  /** Absolute seconds between the player's position and the room's expected one. */
  drift: number;
  /** Whether the player reports it is actually playing (not buffering). */
  playing: boolean;
  /** Consecutive samples above DRIFT_CORRECT observed before this one. */
  samples: number;
  /** Milliseconds since the last correction we issued. */
  sinceCorrectionMs: number;
}

export function decideDrift({
  drift,
  playing,
  samples,
  sinceCorrectionMs,
}: DriftSample): DriftDecision {
  // Buffering and loading report stale positions; seeking then makes it worse.
  if (!playing) return { action: 'wait', reason: 'buffering', samples: 0 };

  if (drift <= DRIFT_CORRECT) return { action: 'ok', samples: 0 };

  const next = Math.min(samples + 1, DRIFT_SAMPLES);

  // A seek we just issued may not be reflected in the player's position yet.
  if (sinceCorrectionMs <= SEEK_COOLDOWN_MS) {
    return { action: 'wait', reason: 'settling', samples: next };
  }

  if (drift >= DRIFT_HARD) return { action: 'correct', reason: 'hard', samples: 0 };
  if (next >= DRIFT_SAMPLES) return { action: 'correct', reason: 'sustained', samples: 0 };

  return { action: 'wait', reason: 'sustained', samples: next };
}
