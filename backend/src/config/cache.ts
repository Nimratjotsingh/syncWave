import Redis from 'ioredis';
import { env } from './env';
import { logger } from './logger';

/**
 * Small cache abstraction. With REDIS_URL configured it is shared between
 * processes (and therefore safe for horizontal scaling); without it we use a
 * bounded in-process LRU with TTLs. Feature code does not care which one runs.
 */

type Entry = { value: string; expiresAt: number };

class MemoryCache {
  private store = new Map<string, Entry>();
  constructor(private readonly max = 2000) {}

  get(key: string): string | null {
    const hit = this.store.get(key);
    if (!hit) return null;
    if (hit.expiresAt < Date.now()) {
      this.store.delete(key);
      return null;
    }
    // refresh LRU position
    this.store.delete(key);
    this.store.set(key, hit);
    return hit.value;
  }

  set(key: string, value: string, ttlMs: number) {
    if (this.store.size >= this.max) {
      const oldest = this.store.keys().next().value;
      if (oldest) this.store.delete(oldest);
    }
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  del(key: string) {
    this.store.delete(key);
  }

  delPrefix(prefix: string) {
    for (const key of this.store.keys()) if (key.startsWith(prefix)) this.store.delete(key);
  }
}

const memory = new MemoryCache();

let redis: Redis | null = null;
let redisSub: Redis | null = null;

if (env.REDIS_URL) {
  redis = new Redis(env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 2 });
  redis.connect().catch((err) => {
    logger.warn({ err: err.message }, 'Redis unavailable, falling back to in-memory cache');
    redis = null;
  });
}

export const isRedisEnabled = () => redis !== null;

export const cache = {
  async get(key: string): Promise<string | null> {
    if (redis) {
      try {
        return await redis.get(key);
      } catch {
        /* fall through to memory */
      }
    }
    return memory.get(key);
  },
  async set(key: string, value: string, ttlMs: number): Promise<void> {
    if (redis) {
      try {
        await redis.set(key, value, 'PX', ttlMs);
        return;
      } catch {
        /* fall through */
      }
    }
    memory.set(key, value, ttlMs);
  },
  async del(key: string): Promise<void> {
    if (redis) {
      try {
        await redis.del(key);
      } catch {
        /* ignore */
      }
    }
    memory.del(key);
  },
  async delPrefix(prefix: string): Promise<void> {
    if (redis) {
      try {
        const keys = await redis.keys(`${prefix}*`);
        if (keys.length) await redis.del(...keys);
      } catch {
        /* ignore */
      }
    }
    memory.delPrefix(prefix);
  },
  async getJson<T>(key: string): Promise<T | null> {
    const raw = await cache.get(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  },
  async setJson(key: string, value: unknown, ttlMs: number): Promise<void> {
    await cache.set(key, JSON.stringify(value), ttlMs);
  },
};

export function getRedisClients() {
  if (!redis) return null;
  if (!redisSub) redisSub = redis.duplicate();
  return { pub: redis, sub: redisSub };
}

export async function closeRedis(): Promise<void> {
  await Promise.allSettled([redis?.quit(), redisSub?.quit()].filter(Boolean) as Promise<unknown>[]);
  redis = null;
  redisSub = null;
}
