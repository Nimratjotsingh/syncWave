import bcrypt from 'bcryptjs';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { logger } from '../config/logger';
import { env } from '../config/env';
import { User } from '../models/User';

/**
 * Creates (or refreshes) two verified local accounts for manual testing:
 * one host and one guest, so room chat and synchronized playback can be
 * exercised from two devices or two app sessions.
 *
 *   npm run seed:demo
 *
 * Safe to run repeatedly: accounts are matched by email and updated in place.
 * It refuses to run when NODE_ENV=production.
 */
export const DEMO_USERS = [
  {
    email: 'demo@syncwave.app',
    username: 'demo',
    displayName: 'Demo User',
    password: 'Demo1234',
  },
  {
    email: 'maya@syncwave.app',
    username: 'maya',
    displayName: 'Maya Guest',
    password: 'Maya1234',
  },
] as const;

async function seedUser(account: (typeof DEMO_USERS)[number]) {
  const usernameOwner = await User.findOne({ username: account.username }).select('email');
  if (usernameOwner && usernameOwner.email !== account.email) {
    throw new Error(`Username "${account.username}" already belongs to ${usernameOwner.email}`);
  }

  const passwordHash = await bcrypt.hash(account.password, 12);
  const user = await User.findOneAndUpdate(
    { email: account.email },
    {
      $set: {
        email: account.email,
        username: account.username,
        displayName: account.displayName,
        passwordHash,
        provider: 'local',
        emailVerified: true,
        blockedUsers: [],
      },
      $unset: { deletedAt: '', emailVerificationTokenHash: '', emailVerificationExpires: '' },
    },
    { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true, runValidators: true },
  );

  logger.info({ userId: String(user._id), email: account.email }, 'Demo user ready');
  return user;
}

async function main() {
  if (env.isProd) {
    logger.error('Refusing to seed demo data with NODE_ENV=production');
    process.exit(1);
  }

  await connectDatabase();

  for (const account of DEMO_USERS) {
    await seedUser(account);
  }

  // eslint-disable-next-line no-console
  console.log(
    `\n  Sign in with either account:\n${DEMO_USERS.map(
      (u) => `    ${u.displayName}\n      email:    ${u.email}\n      password: ${u.password}`,
    ).join('\n')}\n`,
  );

  await disconnectDatabase();
}

main().catch(async (err) => {
  logger.error({ err: (err as Error).message }, 'Seeding failed');
  await disconnectDatabase().catch(() => undefined);
  process.exit(1);
});
