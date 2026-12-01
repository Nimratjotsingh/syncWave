import {
  decideDrift,
  DRIFT_CORRECT,
  DRIFT_HARD,
  DRIFT_SAMPLES,
  SEEK_COOLDOWN_MS,
} from './drift';

const sample = (overrides: Partial<Parameters<typeof decideDrift>[0]> = {}) => ({
  drift: 0,
  playing: true,
  samples: 0,
  sinceCorrectionMs: SEEK_COOLDOWN_MS + 1,
  ...overrides,
});

describe('decideDrift', () => {
  it('tolerates jitter below the soft threshold', () => {
    for (const drift of [0, 0.3, DRIFT_CORRECT]) {
      expect(decideDrift(sample({ drift, samples: DRIFT_SAMPLES - 1 }))).toEqual({
        action: 'ok',
        samples: 0,
      });
    }
  });

  it('does not correct while the player is buffering, and drops the streak', () => {
    expect(decideDrift(sample({ drift: 10, playing: false, samples: 2 }))).toEqual({
      action: 'wait',
      reason: 'buffering',
      samples: 0,
    });
  });

  it('requires sustained drift before a small correction', () => {
    const drift = DRIFT_CORRECT + 0.2;
    const first = decideDrift(sample({ drift, samples: 0 }));
    expect(first).toEqual({ action: 'wait', reason: 'sustained', samples: 1 });

    const second = decideDrift(sample({ drift, samples: first.samples }));
    expect(second).toEqual({ action: 'wait', reason: 'sustained', samples: 2 });

    const third = decideDrift(sample({ drift, samples: second.samples }));
    expect(third).toEqual({ action: 'correct', reason: 'sustained', samples: 0 });
  });

  it('corrects a large gap immediately once the cooldown has passed', () => {
    expect(decideDrift(sample({ drift: DRIFT_HARD, samples: 0 }))).toEqual({
      action: 'correct',
      reason: 'hard',
      samples: 0,
    });
  });

  it('never seeks during the cooldown, even for a large gap', () => {
    for (const drift of [DRIFT_CORRECT + 0.1, DRIFT_HARD, 30]) {
      const decision = decideDrift(sample({ drift, samples: 0, sinceCorrectionMs: 0 }));
      expect(decision.action).toBe('wait');
      expect(decision).not.toHaveProperty('reason', 'buffering');
    }
  });

  it('corrects after the cooldown expires, keeping the accumulated streak', () => {
    const during = decideDrift(
      sample({ drift: DRIFT_HARD + 1, samples: 0, sinceCorrectionMs: SEEK_COOLDOWN_MS }),
    );
    expect(during.action).toBe('wait');

    const after = decideDrift(
      sample({ drift: DRIFT_HARD + 1, samples: during.samples, sinceCorrectionMs: SEEK_COOLDOWN_MS + 1 }),
    );
    expect(after).toEqual({ action: 'correct', reason: 'hard', samples: 0 });
  });

  it('caps the streak so it cannot overflow', () => {
    const decision = decideDrift(
      sample({ drift: DRIFT_CORRECT + 0.1, samples: 100, sinceCorrectionMs: 0 }),
    );
    expect(decision.samples).toBe(DRIFT_SAMPLES);
  });
});
