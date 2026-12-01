import { Types } from 'mongoose';

export interface Cursor {
  createdAt: string;
  id: string;
}

export function encodeCursor(createdAt: Date, id: string): string {
  return Buffer.from(JSON.stringify({ t: createdAt.toISOString(), i: id })).toString('base64url');
}

export function decodeCursor(cursor?: string | null): Cursor | null {
  if (!cursor) return null;
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as {
      t?: string;
      i?: string;
    };
    if (!parsed.t || !parsed.i || !Types.ObjectId.isValid(parsed.i)) return null;
    const date = new Date(parsed.t);
    if (Number.isNaN(date.getTime())) return null;
    return { createdAt: date.toISOString(), id: parsed.i };
  } catch {
    return null;
  }
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
  hasMore: boolean;
}

/**
 * Builds a cursor page from a list fetched with `limit + 1` documents.
 * The extra document is used only to decide whether another page exists.
 */
export function buildPage<T extends { _id: unknown; createdAt: Date }>(
  docs: T[],
  limit: number,
  mapper: (doc: T) => unknown,
): { items: unknown[]; nextCursor: string | null; hasMore: boolean } {
  const hasMore = docs.length > limit;
  const page = hasMore ? docs.slice(0, limit) : docs;
  const last = page[page.length - 1];
  return {
    items: page.map(mapper),
    nextCursor: hasMore && last ? encodeCursor(last.createdAt, String(last._id)) : null,
    hasMore,
  };
}

export function parseLimit(value: unknown, def = 30, max = 100): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return def;
  return Math.min(Math.max(Math.trunc(n), 1), max);
}
