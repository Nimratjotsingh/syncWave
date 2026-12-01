import type { NextFunction, Request, Response } from 'express';
import { cache } from '../config/cache';
import { User } from '../models/User';
import { tokenExpired, unauthorized } from '../utils/errors';
import { verifyAccessToken } from '../utils/tokens';

export interface AuthContext {
  userId: string;
  username: string;
  tokenVersion: number;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

interface CachedAuth {
  id: string;
  username: string;
  tokenVersion: number;
  deleted: boolean;
}

/**
 * Resolves the bearer token to a user. The user row is cached for 30s so a
 * burst of API calls does not hammer MongoDB, while a logout-everywhere
 * (tokenVersion bump) still invalidates sessions almost immediately.
 */
export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw unauthorized('Missing bearer token');
    const token = header.slice(7).trim();
    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch (err) {
      if ((err as Error).name === 'TokenExpiredError') throw tokenExpired();
      throw unauthorized('Invalid token');
    }
    if (payload.typ !== 'access' || !payload.sub) throw unauthorized('Invalid token type');

    const cacheKey = `auth:user:${payload.sub}`;
    let cached = await cache.getJson<CachedAuth>(cacheKey);
    if (!cached) {
      const user = await User.findById(payload.sub)
        .select('_id username tokenVersion deletedAt')
        .lean();
      if (!user) throw unauthorized('Account not found');
      cached = {
        id: String(user._id),
        username: user.username,
        tokenVersion: user.tokenVersion ?? 0,
        deleted: Boolean(user.deletedAt),
      };
      await cache.setJson(cacheKey, cached, 30_000);
    }
    if (cached.deleted) throw unauthorized('Account is deactivated');
    if ((payload.ver ?? 0) !== cached.tokenVersion) throw unauthorized('Session revoked');

    req.auth = { userId: cached.id, username: cached.username, tokenVersion: cached.tokenVersion };
    next();
  } catch (err) {
    next(err);
  }
}

export function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return next();
  requireAuth(req, _res, next);
}

/** Utility for services that need the authenticated user id and nothing else. */
export function authId(req: Request): string {
  if (!req.auth) throw unauthorized();
  return req.auth.userId;
}
