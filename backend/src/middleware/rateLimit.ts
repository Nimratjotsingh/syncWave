import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import type { Request } from 'express';
import { env } from '../config/env';

/** Signed-in users are limited per account; guests are limited per IPv6-safe IP. */
const keyByUserOrIp = (req: Request): string =>
  req.auth?.userId ?? (req.ip ? ipKeyGenerator(req.ip) : 'anonymous');

/**
 * HTTP limits. These use the in-memory store, which is correct for a single
 * instance; when scaling horizontally put a shared store in front (nginx limit_req
 * or rate-limit-redis) — see docs/DEPLOYMENT.md.
 */
export const apiLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: env.RATE_LIMIT_MAX,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: keyByUserOrIp,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many requests, slow down' } },
});

export const authLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: env.AUTH_RATE_LIMIT_MAX,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skipSuccessfulRequests: false,
  message: {
    success: false,
    error: { code: 'RATE_LIMITED', message: 'Too many attempts, try again shortly' },
  },
});

export const uploadLimiter = rateLimit({
  windowMs: 60_000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: keyByUserOrIp,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Upload limit reached' } },
});

/** Small token bucket used by socket events (per socket, per event). */
export class SocketRateLimiter {
  private buckets = new Map<string, { tokens: number; resetAt: number }>();

  constructor(
    private readonly capacity: number,
    private readonly windowMs: number,
  ) {}

  consume(key: string): boolean {
    const now = Date.now();
    const bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      this.buckets.set(key, { tokens: this.capacity - 1, resetAt: now + this.windowMs });
      return true;
    }
    if (bucket.tokens <= 0) return false;
    bucket.tokens -= 1;
    return true;
  }

  /** Periodic pruning keeps the map from growing with disconnected sockets. */
  prune(): void {
    const now = Date.now();
    for (const [key, bucket] of this.buckets) if (bucket.resetAt <= now) this.buckets.delete(key);
  }
}
