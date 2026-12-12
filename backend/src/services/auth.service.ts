import bcrypt from 'bcryptjs';
import { Types } from 'mongoose';
import { cache } from '../config/cache';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { RefreshToken } from '../models/RefreshToken';
import { User, type IUser } from '../models/User';
import { AppError, badRequest, conflict, forbidden, unauthorized } from '../utils/errors';
import { randomDigits, randomToken, safeEqual, sha256 } from '../utils/crypto';
import { mintRefreshToken, signAccessToken } from '../utils/tokens';
import { publicUser } from '../utils/serializers';
import { sendPasswordResetEmail, sendVerificationEmail } from './mailer';

const BCRYPT_ROUNDS = 12;
const MAX_ACTIVE_SESSIONS = 10;
const VERIFICATION_TTL_MS = 10 * 60 * 1000;
const MAX_VERIFICATION_ATTEMPTS = 5;

export interface SessionMeta {
  userAgent?: string;
  ip?: string;
}

export interface AuthResult {
  user: ReturnType<typeof publicUser>;
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  devTokens?: { passwordResetToken?: string };
}

export interface RegisterResult {
  user: ReturnType<typeof publicUser>;
  requiresVerification: true;
  email: string;
  devTokens?: { emailVerificationCode?: string };
}

async function issueTokens(userId: string, meta: SessionMeta, family?: string) {
  const user = await User.findById(userId).select('username tokenVersion');
  if (!user) throw unauthorized('Account not found');
  const access = signAccessToken({
    userId: String(user._id),
    username: user.username,
    tokenVersion: user.tokenVersion ?? 0,
  });
  const refresh = mintRefreshToken(family);
  await RefreshToken.create({
    userId: new Types.ObjectId(userId),
    tokenHash: refresh.tokenHash,
    family: refresh.family,
    jti: refresh.jti,
    expiresAt: refresh.expiresAt,
    userAgent: meta.userAgent?.slice(0, 300),
    ip: meta.ip?.slice(0, 60),
  });
  return { accessToken: access.token, refreshToken: refresh.token, expiresIn: access.expiresIn };
}

/** Caps the number of live sessions per account (oldest revoked first). */
async function trimSessions(userId: string) {
  const active = await RefreshToken.find({ userId, revokedAt: null })
    .sort({ createdAt: -1 })
    .skip(MAX_ACTIVE_SESSIONS)
    .select('_id');
  if (active.length) {
    await RefreshToken.updateMany(
      { _id: { $in: active.map((t) => t._id) } },
      { $set: { revokedAt: new Date() } },
    );
  }
}

async function markVerified(user: IUser): Promise<void> {
  user.emailVerified = true;
  user.emailVerificationTokenHash = undefined;
  user.emailVerificationExpires = undefined;
  user.emailVerificationAttempts = 0;
  await user.save();
}

export const authService = {
  async register(input: {
    email: string;
    password: string;
    username: string;
    displayName: string;
  }): Promise<RegisterResult> {
    const email = input.email.toLowerCase().trim();
    const username = input.username.toLowerCase().trim();

    const existing = await User.findOne({
      $or: [{ email }, { username }],
      deletedAt: null,
    }).select('email username');
    if (existing) {
      throw conflict(existing.email === email ? 'Email already registered' : 'Username already taken');
    }

    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
    const verificationCode = randomDigits(6);
    const user = await User.create({
      email,
      username,
      displayName: input.displayName.trim(),
      passwordHash,
      provider: 'local',
      emailVerified: false,
      emailVerificationTokenHash: sha256(verificationCode),
      emailVerificationExpires: new Date(Date.now() + VERIFICATION_TTL_MS),
      emailVerificationAttempts: 0,
    });

    void sendVerificationEmail(email, verificationCode);

    // Sign-up does not create a session: the user must enter the code first.
    return {
      user: publicUser(user, { relation: 'self' }),
      requiresVerification: true,
      email,
      devTokens: env.exposeDevTokens ? { emailVerificationCode: verificationCode } : undefined,
    };
  },

  async login(email: string, password: string, meta: SessionMeta): Promise<AuthResult> {
    const user = await User.findOne({ email: email.toLowerCase().trim(), deletedAt: null }).select(
      '+passwordHash',
    );
    // Constant-ish work for unknown emails to avoid user enumeration via timing.
    const hash = user?.passwordHash ?? '$2a$12$invalidsaltinvalidsaltinvalidsaltinvalidsa';
    const ok = await bcrypt.compare(password, hash).catch(() => false);
    if (!user || !ok) throw unauthorized('Invalid email or password');
    if (!user.passwordHash) throw badRequest('This account uses Google sign-in. Continue with Google.');
    if (user.suspendedAt) throw forbidden('Account suspended');
    if (!user.emailVerified) {
      throw new AppError(
        403,
        'EMAIL_NOT_VERIFIED',
        'Verify your email before signing in. Check your inbox for the 6-digit code.',
        { email: user.email },
      );
    }

    const tokens = await issueTokens(String(user._id), meta);
    await trimSessions(String(user._id));
    await User.updateOne({ _id: user._id }, { $set: { lastSeen: new Date() } });
    return { user: publicUser(user, { relation: 'self' }), ...tokens };
  },

  /**
   * Rotates a refresh token. Reuse of an already-rotated token revokes the whole
   * family — that is the standard detection for a stolen token.
   */
  async refresh(rawToken: string, meta: SessionMeta): Promise<AuthResult> {
    if (!rawToken) throw unauthorized('Refresh token required');
    const tokenHash = sha256(rawToken);
    const doc = await RefreshToken.findOne({ tokenHash });
    if (!doc) throw unauthorized('Invalid refresh token');

    if (doc.revokedAt) {
      await RefreshToken.updateMany(
        { family: doc.family, revokedAt: null },
        { $set: { revokedAt: new Date() } },
      );
      logger.warn({ userId: String(doc.userId) }, 'Refresh token reuse detected; family revoked');
      throw unauthorized('Session expired, please sign in again');
    }
    if (doc.expiresAt.getTime() <= Date.now()) {
      throw unauthorized('Session expired, please sign in again');
    }

    const user = await User.findOne({ _id: doc.userId, deletedAt: null }).select(
      'username tokenVersion',
    );
    if (!user) throw unauthorized('Account not found');

    const rotated = mintRefreshToken(doc.family);
    doc.revokedAt = new Date();
    doc.replacedByTokenHash = rotated.tokenHash;
    await doc.save();

    await RefreshToken.create({
      userId: doc.userId,
      tokenHash: rotated.tokenHash,
      family: doc.family,
      jti: rotated.jti,
      expiresAt: rotated.expiresAt,
      userAgent: meta.userAgent?.slice(0, 300),
      ip: meta.ip?.slice(0, 60),
    });

    const access = signAccessToken({
      userId: String(user._id),
      username: user.username,
      tokenVersion: user.tokenVersion ?? 0,
    });
    const fresh = await User.findById(user._id);
    return {
      user: publicUser(fresh ?? user, { relation: 'self' }),
      accessToken: access.token,
      refreshToken: rotated.token,
      expiresIn: access.expiresIn,
    };
  },

  async logout(rawToken: string | undefined, userId: string, allDevices = false): Promise<void> {
    if (allDevices) {
      await RefreshToken.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
      await User.updateOne({ _id: userId }, { $inc: { tokenVersion: 1 } });
      await cache.del(`auth:user:${userId}`);
      return;
    }
    if (rawToken) {
      await RefreshToken.updateOne(
        { tokenHash: sha256(rawToken), userId },
        { $set: { revokedAt: new Date() } },
      );
    }
  },

  async requestPasswordReset(email: string): Promise<{ devToken?: string }> {
    const user = await User.findOne({ email: email.toLowerCase().trim(), deletedAt: null });
    // Always return success to avoid disclosing registered addresses.
    if (!user) return {};
    const token = randomToken(32);
    user.passwordResetTokenHash = sha256(token);
    user.passwordResetExpires = new Date(Date.now() + 60 * 60 * 1000);
    await user.save();
    void sendPasswordResetEmail(user.email, token);
    return env.exposeDevTokens ? { devToken: token } : {};
  },

  async resetPassword(token: string, newPassword: string): Promise<void> {
    const user = await User.findOne({
      passwordResetTokenHash: sha256(token),
      passwordResetExpires: { $gt: new Date() },
      deletedAt: null,
    }).select('+passwordResetTokenHash +passwordResetExpires');
    if (!user) throw badRequest('Invalid or expired reset link');

    user.passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    user.passwordResetTokenHash = undefined;
    user.passwordResetExpires = undefined;
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    await user.save();
    await RefreshToken.updateMany(
      { userId: user._id, revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );
    await cache.del(`auth:user:${String(user._id)}`);
  },

  /** Accepts the emailed 6-digit code; old token links still verify once. */
  async verifyEmail(input: { email?: string; code?: string; token?: string }): Promise<void> {
    if (input.token) {
      const legacy = await User.findOne({
        emailVerificationTokenHash: sha256(input.token),
        emailVerificationExpires: { $gt: new Date() },
        deletedAt: null,
      }).select('+emailVerificationTokenHash +emailVerificationExpires');
      if (!legacy) throw badRequest('Invalid or expired verification code');
      await markVerified(legacy);
      return;
    }

    const email = (input.email ?? '').toLowerCase().trim();
    const code = (input.code ?? '').trim();
    const user = await User.findOne({ email, deletedAt: null }).select(
      '+emailVerificationTokenHash +emailVerificationExpires',
    );
    if (!user) throw badRequest('That code is not correct. Check the email and try again.');
    if (user.emailVerified) return;
    if (!user.emailVerificationTokenHash || !user.emailVerificationExpires) {
      throw badRequest('Request a new code.');
    }
    if (user.emailVerificationExpires.getTime() <= Date.now()) {
      throw badRequest('This code expired. Request a new one.');
    }
    if ((user.emailVerificationAttempts ?? 0) >= MAX_VERIFICATION_ATTEMPTS) {
      throw badRequest('Too many attempts. Request a new code.');
    }
    if (!safeEqual(sha256(code), user.emailVerificationTokenHash)) {
      user.emailVerificationAttempts = (user.emailVerificationAttempts ?? 0) + 1;
      await user.save();
      throw badRequest('That code is not correct. Check the email and try again.');
    }
    await markVerified(user);
  },

  /** Public: sends a fresh code when an unverified account matches. */
  async resendVerification(email: string): Promise<{ devCode?: string }> {
    const user = await User.findOne({ email: email.toLowerCase().trim(), deletedAt: null });
    if (!user || user.emailVerified) return {};
    const code = randomDigits(6);
    user.emailVerificationTokenHash = sha256(code);
    user.emailVerificationExpires = new Date(Date.now() + VERIFICATION_TTL_MS);
    user.emailVerificationAttempts = 0;
    await user.save();
    void sendVerificationEmail(user.email, code);
    return env.exposeDevTokens ? { devCode: code } : {};
  },

  /**
   * Google sign-in using an ID token verified against Google's public endpoint.
   * Requires only the OAuth *client id* (public), never an API key or secret.
   */
  async loginWithGoogle(idToken: string, meta: SessionMeta): Promise<AuthResult> {
    if (!env.GOOGLE_CLIENT_ID) {
      throw badRequest('Google sign-in is not configured on this server');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    let claims: { sub?: string; email?: string; email_verified?: string | boolean; name?: string; aud?: string };
    try {
      const res = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`,
        { signal: controller.signal },
      );
      if (!res.ok) throw unauthorized('Google token rejected');
      claims = (await res.json()) as typeof claims;
    } finally {
      clearTimeout(timer);
    }
    if (claims.aud !== env.GOOGLE_CLIENT_ID) throw unauthorized('Google token audience mismatch');
    if (!claims.sub || !claims.email) throw unauthorized('Google account is missing an email');

    const email = claims.email.toLowerCase();
    let user = await User.findOne({
      $or: [{ providerId: claims.sub }, { email }],
      deletedAt: null,
    });
    if (user) {
      if (!user.providerId) {
        user.providerId = claims.sub;
        user.provider = 'google';
      }
      user.emailVerified = true;
      await user.save();
    } else {
      const base = email.split('@')[0].replace(/[^a-z0-9_.]/g, '').slice(0, 18) || 'user';
      let username = base;
      for (let i = 0; i < 20 && (await User.exists({ username })); i += 1) {
        username = `${base}${Math.floor(Math.random() * 9999)}`;
      }
      user = await User.create({
        email,
        username,
        displayName: (claims.name ?? base).slice(0, 48),
        provider: 'google',
        providerId: claims.sub,
        emailVerified: true,
      });
    }
    const tokens = await issueTokens(String(user._id), meta);
    return { user: publicUser(user, { relation: 'self' }), ...tokens };
  },

  async listSessions(userId: string) {
    const sessions = await RefreshToken.find({ userId, revokedAt: null, expiresAt: { $gt: new Date() } })
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();
    return sessions.map((s) => ({
      id: String(s._id),
      createdAt: s.createdAt,
      expiresAt: s.expiresAt,
      userAgent: s.userAgent,
      ip: s.ip,
    }));
  },

  async revokeSession(userId: string, sessionId: string): Promise<void> {
    if (!Types.ObjectId.isValid(sessionId)) throw badRequest('Invalid session');
    await RefreshToken.updateOne(
      { _id: sessionId, userId },
      { $set: { revokedAt: new Date() } },
    );
  },
};
