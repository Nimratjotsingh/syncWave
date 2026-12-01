import path from 'path';
import express, { type Express } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import pinoHttp from 'pino-http';
import { env } from './config/env';
import { logger } from './config/logger';
import routes from './routes';
import { errorHandler, notFoundHandler } from './middleware/error';
import { apiLimiter } from './middleware/rateLimit';

export function createApp(): Express {
  const app = express();
  app.set('trust proxy', 1);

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
  app.get('/', (_req, res) => {
    res.json({ ok: true, service: 'SyncWave API', docs: '/api/health' });
  });

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
