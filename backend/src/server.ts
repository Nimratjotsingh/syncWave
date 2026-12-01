import http from 'http';
import { createApp } from './app';
import { env } from './config/env';
import { logger } from './config/logger';
import { closeRedis } from './config/cache';
import { connectDatabase, disconnectDatabase } from './config/db';
import { initSocketServer } from './sockets';
import { startJobs, stopJobs } from './jobs';
import { User } from './models/User';

async function main() {
  await connectDatabase();
  // A crash can leave users marked online; reset on boot (presence is rebuilt
  // by live socket connections).
  await User.updateMany({ isOnline: true }, { $set: { isOnline: false, lastSeen: new Date() } });

  const app = createApp();
  const server = http.createServer(app);
  const io = initSocketServer(server);

  await new Promise<void>((resolve) => {
    server.listen(env.PORT, '0.0.0.0', () => resolve());
  });
  logger.info(
    { port: env.PORT, env: env.NODE_ENV, redis: Boolean(env.REDIS_URL), storage: env.STORAGE_DRIVER },
    'SyncWave API listening',
  );

  startJobs(io);

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Graceful shutdown started');
    // Stop accepting new connections, then give sockets a moment to flush.
    server.close();
    io.close();
    stopJobs();
    try {
      await disconnectDatabase();
      await closeRedis();
    } catch (err) {
      logger.warn({ err: (err as Error).message }, 'Error during shutdown cleanup');
    }
    logger.info('Shutdown complete');
    setTimeout(() => process.exit(0), 200).unref();
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('unhandledRejection', (reason) => {
    logger.error({ reason }, 'Unhandled promise rejection');
  });
  process.on('uncaughtException', (err) => {
    logger.error({ err }, 'Uncaught exception — exiting');
    void shutdown('uncaughtException');
  });
}

main().catch((err) => {
  logger.error({ err }, 'Fatal startup error');
  process.exit(1);
});
