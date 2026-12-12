import http from 'http';
import path from 'path';
import { pathToFileURL } from 'url';
import { createApp, type SiteHandler } from './app';
import { env } from './config/env';
import { logger } from './config/logger';
import { closeRedis } from './config/cache';
import { connectDatabase, disconnectDatabase } from './config/db';
import { initSocketServer } from './sockets';
import { startJobs, stopJobs } from './jobs';
import { User } from './models/User';

/**
 * The marketing site and its admin panel live in ../website and run in this
 * same process, on the same port. Set SERVE_SITE=false to run the API alone.
 */
async function loadSiteHandler(): Promise<SiteHandler | undefined> {
  if (!env.SERVE_SITE) {
    logger.info('Website disabled (SERVE_SITE=false)');
    return undefined;
  }
  const file = path.resolve(__dirname, '../../website/server.mjs');
  // The website calls the API over HTTP for its console; point it at this port.
  if (!process.env.SYNCWAVE_API_URL) {
    process.env.SYNCWAVE_API_URL = `http://127.0.0.1:${env.PORT}/api`;
  }
  const module = await import(pathToFileURL(file).href);
  const handler = module.handleSiteRequest as SiteHandler | undefined;
  if (typeof handler !== 'function') {
    throw new Error(`Website handler missing: ${file}`);
  }
  logger.info({ file }, 'Website mounted on the API server');
  return handler;
}

async function main() {
  await connectDatabase();
  // A crash can leave users marked online; reset on boot (presence is rebuilt
  // by live socket connections).
  await User.updateMany({ isOnline: true }, { $set: { isOnline: false, lastSeen: new Date() } });

  // Promote configured operators. Development defaults to the demo account so
  // the local admin console works without manual database edits.
  const adminEmails = (process.env.ADMIN_EMAILS ?? (env.isProd ? '' : 'demo@syncwave.app'))
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  if (adminEmails.length) {
    const promoted = await User.updateMany(
      { email: { $in: adminEmails } },
      { $set: { role: 'admin' } },
    );
    logger.info({ emails: adminEmails, matched: promoted.modifiedCount }, 'Admin accounts ensured');
  }

  const siteHandler = await loadSiteHandler();
  const app = createApp(siteHandler);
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
