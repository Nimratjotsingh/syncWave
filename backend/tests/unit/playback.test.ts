import {
  applyCommand,
  clampPosition,
  currentPosition,
  DRIFT_THRESHOLD_SECONDS,
  measureDrift,
  snapshotOf,
  tickSnapshot,
} from '../../src/services/playback';

const baseRoom = {
  playbackState: 'playing' as const,
  playbackPosition: 10,
  playbackUpdatedAt: 0,
  playbackRate: 1,
  playbackRevision: 3,
  currentMedia: { duration: 300 },
};

describe('playback engine', () => {
  it('derives the position from the server clock', () => {
    expect(currentPosition(baseRoom, 5000)).toBeCloseTo(15, 3);
    expect(currentPosition({ ...baseRoom, playbackRate: 2 }, 5000)).toBeCloseTo(20, 3);
  });

  it('does not advance while paused', () => {
    expect(currentPosition({ ...baseRoom, playbackState: 'paused' }, 60_000)).toBe(10);
  });

  it('clamps position to the media duration', () => {
    expect(currentPosition(baseRoom, 10 * 60_000)).toBeCloseTo(300 - 0.25, 2);
    expect(clampPosition(-5)).toBe(0);
    expect(clampPosition(50, 30)).toBeCloseTo(29.75, 2);
  });

  it('rebases position when pausing', () => {
    const result = applyCommand(baseRoom, { type: 'pause' }, 5000);
    expect(result.state).toBe('paused');
    expect(result.position).toBeCloseTo(15, 3);
    expect(result.changed).toBe(true);
  });

  it('treats a repeated play as a no-op', () => {
    const paused = { ...baseRoom, playbackState: 'paused' as const };
    const play = applyCommand(paused, { type: 'play' }, 1000);
    expect(play.state).toBe('playing');
    expect(play.changed).toBe(true);
    const again = applyCommand({ ...baseRoom, playbackState: 'playing' }, { type: 'play' }, 1000);
    expect(again.changed).toBe(false);
  });

  it('applies seeks and clamps them', () => {
    const seek = applyCommand(baseRoom, { type: 'seek', position: 999 }, 2000);
    expect(seek.position).toBeCloseTo(299.75, 2);
    expect(seek.changed).toBe(true);
  });

  it('bounds playback rate', () => {
    expect(applyCommand(baseRoom, { type: 'speed', rate: 10 }).rate).toBe(4);
    expect(applyCommand(baseRoom, { type: 'speed', rate: 0.1 }).rate).toBe(0.25);
  });

  it('detects drift larger than the threshold', () => {
    const room = { ...baseRoom, playbackUpdatedAt: 0 };
    const expected = currentPosition(room, 10_000); // 20s
    const report = measureDrift(room, expected + DRIFT_THRESHOLD_SECONDS + 0.5, 10_000);
    expect(report.shouldResync).toBe(true);
    expect(report.suggestedPosition).toBeCloseTo(expected, 3);
    expect(measureDrift(room, expected + 0.1, 10_000).shouldResync).toBe(false);
  });

  it('builds a snapshot with server timestamps', () => {
    const snap = snapshotOf(baseRoom, 7000);
    expect(snap.position).toBeCloseTo(17, 3);
    expect(snap.updatedAt).toBe(7000);
    expect(snap.revision).toBe(3);
    expect(snap.source).toBe('none');
  });

  it('sends a complete snapshot for reconciliation ticks', () => {
    // A partial tick used to wipe `updatedAt`/`media` on clients and seek the
    // video back to zero every interval.
    const media = {
      provider: 'youtube' as const,
      mediaType: 'video' as const,
      mediaId: 'abc123',
      url: 'https://www.youtube.com/watch?v=abc123',
      title: 'Demo',
      duration: 300,
    };
    const snap = tickSnapshot({ ...baseRoom, currentMedia: media }, 8000);

    expect(snap).toMatchObject({
      state: 'playing',
      updatedAt: 8000,
      revision: 3,
      source: 'youtube',
      media: { mediaId: 'abc123', duration: 300 },
    });
    expect(snap.position).toBeCloseTo(18, 3);
    expect(Number.isFinite(snap.updatedAt)).toBe(true);
  });

  it('serializes currentMedia to public fields, not subdocument internals', () => {
    // `currentMedia` is a Mongoose subdocument on a loaded room: spreading it
    // exposes $__parent/_doc instead of the media fields clients read.
    const subdocument = {
      provider: 'youtube',
      mediaType: 'video',
      mediaId: 'dQw4w9WgXcQ',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      title: 'Demo video',
      duration: 120,
      $__parent: {},
      _doc: { provider: 'youtube' },
    };
    const snap = snapshotOf({ ...baseRoom, currentMedia: subdocument as never }, 1000);

    expect(snap.media).toMatchObject({
      provider: 'youtube',
      mediaId: 'dQw4w9WgXcQ',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    });
    expect(snap.media).not.toHaveProperty('$__parent');
    expect(snap.media).not.toHaveProperty('_doc');
  });

  it('rejects an empty media change by resetting to zero', () => {
    const result = applyCommand(baseRoom, { type: 'media-change' }, 1000);
    expect(result.position).toBe(0);
    expect(result.state).toBe('paused');
    expect(result.changed).toBe(true);
  });
});
