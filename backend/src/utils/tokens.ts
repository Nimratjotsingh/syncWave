import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env';
import { randomToken, sha256 } from './crypto';
import type { JwtPayload } from '../types';

export interface AccessTokenPayload extends JwtPayload {
  sub: string;
  typ: 'access';
  username: string;
  ver: number;
}

export function signAccessToken(params: {
  userId: string;
  username: string;
  tokenVersion: number;
}): { token: string; expiresIn: number } {
  const options: SignOptions = {
    expiresIn: env.ACCESS_TOKEN_TTL as SignOptions['expiresIn'],
    issuer: 'syncwave',
    audience: 'syncwave-app',
  };
  const token = jwt.sign(
    { sub: params.userId, typ: 'access', username: params.username, ver: params.tokenVersion },
    env.JWT_ACCESS_SECRET,
    options,
  );
  const decoded = jwt.decode(token) as { exp?: number } | null;
  const expiresIn = decoded?.exp ? Math.max(decoded.exp - Math.floor(Date.now() / 1000), 0) : 900;
  return { token, expiresIn };
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  return jwt.verify(token, env.JWT_ACCESS_SECRET, {
    issuer: 'syncwave',
    audience: 'syncwave-app',
  }) as AccessTokenPayload;
}

export interface MintedRefreshToken {
  token: string;
  tokenHash: string;
  expiresAt: Date;
  family: string;
  jti: string;
}

/** Refresh tokens are opaque random strings; only their SHA-256 hash is stored. */
export function mintRefreshToken(family?: string): MintedRefreshToken {
  const token = randomToken(48);
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
  return {
    token,
    tokenHash: sha256(token),
    expiresAt,
    family: family ?? randomToken(12),
    jti: randomToken(12),
  };
}
