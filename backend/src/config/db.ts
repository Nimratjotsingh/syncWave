import mongoose from 'mongoose';
import { env } from './env';
import { logger } from './logger';

mongoose.set('strictQuery', true);
// Note: do NOT enable `sanitizeFilter` here. Mongoose rewrites every operator
// filter ($lt/$gt/$in/$ne/...) into `$eq`, which fails casting at runtime. This
// API never passes raw request data as a filter: zod validates input and
// services build each filter field by field.

export async function connectDatabase(uri: string = env.MONGODB_URI): Promise<void> {
  let attempt = 0;
  // Retry a few times so docker-compose ordering is not fatal.
  for (;;) {
    try {
      await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 8000,
        maxPoolSize: 20,
        autoIndex: !env.isProd, // production: build indexes explicitly (see docs)
      });
      logger.info({ db: mongoose.connection.name }, 'MongoDB connected');
      return;
    } catch (err) {
      attempt += 1;
      if (attempt >= 5) throw err;
      logger.warn({ attempt, err: (err as Error).message }, 'MongoDB connection failed, retrying');
      await new Promise((r) => setTimeout(r, Math.min(1000 * attempt, 5000)));
    }
  }
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
  logger.info('MongoDB disconnected');
}

export function isDbConnected(): boolean {
  return mongoose.connection.readyState === 1;
}
