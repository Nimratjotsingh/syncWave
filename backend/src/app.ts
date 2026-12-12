import path from 'path';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import pinoHttp from 'pino-http';
import { env } from './config/env';
import { logger } from './config/logger';
import routes from './routes';
import { errorHandler, notFoundHandler } from './middleware/error';
import { apiLimiter } from './middleware/rateLimit';

export type SiteHandler = (req: Request, res: Response, next: NextFunction) => unknown;

/**
 * Paths under /api that belong to the website (its own SQLite-backed admin
 * console), not to this API. Everything else under /api is an API route.
 */
const SITE_API_PATHS = [
  /^\/api\/content$/,
  /^\/api\/contact$/,
  /^\/api\/console\//,
  /^\/api\/admin\/(session|content|login|logout|stats|activity|messages|export|upload)(\/|$)/,
];

/**
 * True when the website owns the path. Infrastructure paths and API routes
 * are excluded so they keep working exactly as before.
 */
function isSiteRequest(pathname: string): boolean {
  if (pathname.startsWith('/api/')) return SITE_API_PATHS.some((pattern) => pattern.test(pathname));
  if (pathname === '/api') return false;
  if (pathname === '/health') return false;
  if (pathname.startsWith('/socket.io')) return false;
  if (pathname.startsWith('/uploads/')) return false;
  return true;
}

export function createApp(siteHandler?: SiteHandler): Express {
  const app = express();
  app.set('trust proxy', 1);

  // The website is mounted first so it reads its own request bodies (contact
  // form, admin uploads) before Express's JSON parser consumes the stream.
  if (siteHandler) {
    app.use((req, res, next) => {
      if (!isSiteRequest(req.path)) return next();
      Promise.resolve(siteHandler(req, res, next)).catch(next);
    });
  }

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: false, // API only; CSP belongs to the web front end
    }),
  );
  app.use(
    cors({
      origin:
        env.corsOrigins === '*'
          ? true
          : (origin, callback) => {
              // Mobile apps send no Origin header; allow those.
              if (!origin || env.corsOrigins.includes(origin)) return callback(null, true);
              return callback(new Error('Not allowed by CORS'));
            },
      credentials: true,
      maxAge: 86_400,
    }),
  );
  app.use(compression());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));

  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req.headers['x-request-id'] as string) ?? undefined,
      serializers: {
        req: (req) => ({ id: req.id, method: req.method, url: req.url }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
    }),
  );

  // Website uploads (images added from the admin panel) and API uploads
  // (avatars, chat attachments) share the public /uploads path.
  app.use(
    '/uploads',
    express.static(path.resolve(__dirname, '../../website/public/uploads'), {
      maxAge: '1h',
      fallthrough: true,
    }),
  );

  // Uploaded files (disk driver) are served read-only from a dedicated folder.
  app.use(
    '/uploads',
    express.static(path.resolve(env.UPLOAD_DIR), {
      maxAge: '7d',
      immutable: true,
      fallthrough: false,
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      },
    }),
  );

  app.use('/api', apiLimiter, routes);
  // Docker and hosting health checks probe /health.
  app.get('/health', (_req, res) => {
    res.json({ ok: true, service: 'SyncWave' });
  });
  app.get('/', (_req, res) => {
    res.json({ ok: true, service: 'SyncWave API', docs: '/api/health' });
  });

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
