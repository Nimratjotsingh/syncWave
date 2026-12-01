import {
  applyReorder,
  nextPosition,
  nextQueueItem,
  rankQueue,
  toggleVote,
} from '../../src/services/queue.logic';

const item = (
  id: string,
  votes: string[],
  position: number,
  createdAt = 0,
  status: 'queued' | 'playing' = 'queued',
) => ({ id, votes, position, createdAt, status });

describe('queue ranking', () => {
  it('orders by votes then FIFO position', () => {
    const ranked = rankQueue([
      item('a', [], 0),
      item('b', ['u1', 'u2'], 2),
      item('c', ['u1'], 1),
      item('d', ['u1'], 3),
    ]);
    expect(ranked.map((i) => i.id)).toEqual(['b', 'c', 'd', 'a']);
  });

  it('breaks ties by creation time when positions collide', () => {
    const ranked = rankQueue([item('new', [], 0, 200), item('old', [], 0, 100)]);
    expect(ranked.map((i) => i.id)).toEqual(['old', 'new']);
  });

  it('ignores non-queued items', () => {
    const ranked = rankQueue([item('playing', ['u1'], 0, 0, 'playing'), item('queued', [], 1)]);
    expect(ranked.map((i) => i.id)).toEqual(['queued']);
    expect(nextQueueItem([item('playing', ['u1'], 0, 0, 'playing')])).toBeNull();
  });

  it('toggles votes without duplicates', () => {
    expect(toggleVote([], 'u1')).toEqual({ votes: ['u1'], added: true });
    expect(toggleVote(['u1'], 'u1')).toEqual({ votes: [], added: false });
    const twice = toggleVote(toggleVote(['u1'], 'u2').votes, 'u2');
    expect(twice.votes).toEqual(['u1']);
  });

  it('applies a partial reorder and keeps unknown items at the end', () => {
    const ordered = applyReorder(['a', 'b', 'c'], ['c', 'a']);
    expect(ordered).toEqual([
      { id: 'c', position: 0 },
      { id: 'a', position: 1 },
      { id: 'b', position: 2 },
    ]);
  });

  it('appends new items after the highest position', () => {
    expect(nextPosition([{ position: 0 }, { position: 4 }])).toBe(5);
    expect(nextPosition([])).toBe(0);
  });
});
