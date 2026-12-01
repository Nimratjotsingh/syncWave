export interface RankableItem {
  id: string;
  votes: string[];
  position: number;
  createdAt: number;
  status: 'queued' | 'playing' | 'played' | 'skipped';
}

/**
 * Voting order: highest votes first, ties broken by queue position (FIFO), then
 * by creation time. `position` is the stable insertion order; the host can
 * override it explicitly.
 */
export function rankQueue<T extends RankableItem>(items: T[]): T[] {
  return [...items]
    .filter((item) => item.status === 'queued')
    .sort((a, b) => {
      if (b.votes.length !== a.votes.length) return b.votes.length - a.votes.length;
      if (a.position !== b.position) return a.position - b.position;
      return a.createdAt - b.createdAt;
    });
}

export function nextQueueItem<T extends RankableItem>(items: T[]): T | null {
  return rankQueue(items)[0] ?? null;
}

/** Toggles a vote; returns the new voter list. */
export function toggleVote(votes: string[], userId: string): { votes: string[]; added: boolean } {
  if (votes.includes(userId)) {
    return { votes: votes.filter((v) => v !== userId), added: false };
  }
  return { votes: [...votes, userId], added: true };
}

/** Applies a reorder command, returning new positions keyed by id. */
export function applyReorder(ids: string[], orderedIds: string[]): { id: string; position: number }[] {
  const valid = orderedIds.filter((id) => ids.includes(id));
  const remaining = ids.filter((id) => !valid.includes(id));
  const finalOrder = [...valid, ...remaining];
  return finalOrder.map((id, index) => ({ id, position: index }));
}

export function nextPosition(items: { position: number }[]): number {
  return items.reduce((max, item) => Math.max(max, item.position), -1) + 1;
}
