import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const bool = (def: boolean) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === '' ? def : v === 'true' || v === '1'));

const int = (def: number, min = 0) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === '' ? def : Number(v)))
    .pipe(z.number().int().min(min));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: int(4000, 1),
  LOG_LEVEL: z.string().default('info'),
  PUBLIC_URL: z.string().default('http://localhost:4000'),
  // Serve the marketing site and admin panel from this API process.
  SERVE_SITE: bool(true),

  MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/syncwave'),
  JWT_ACCESS_SECRET: z.string().min(16).default('change-me-dev-access-secret-at-least-32-chars'),
  JWT_REFRESH_SECRET: z.string().min(16).default('change-me-dev-refresh-secret-at-least-32-chars'),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: int(30, 1),
  CORS_ORIGINS: z.string().default('*'),

  REDIS_URL: z.string().optional().default(''),

  STORAGE_DRIVER: z.enum(['disk', 'cloudinary', 's3']).default('disk'),
  UPLOAD_DIR: z.string().default('./uploads'),
  MAX_UPLOAD_MB: int(25, 1),
  CLOUDINARY_CLOUD_NAME: z.string().optional().default(''),
  CLOUDINARY_API_KEY: z.string().optional().default(''),
  CLOUDINARY_API_SECRET: z.string().optional().default(''),
  CLOUDINARY_FOLDER: z.string().default('syncwave'),
  S3_BUCKET: z.string().optional().default(''),
  S3_REGION: z.string().default('auto'),
  S3_ENDPOINT: z.string().optional().default(''),
  S3_ACCESS_KEY_ID: z.string().optional().default(''),
  S3_SECRET_ACCESS_KEY: z.string().optional().default(''),
  S3_PUBLIC_URL: z.string().optional().default(''),

  MAIL_DRIVER: z.enum(['console', 'smtp', 'resend']).default('console'),
  MAIL_FROM: z.string().default('SyncWave <no-reply@syncwave.local>'),
  SMTP_URL: z.string().optional().default(''),
  RESEND_API_KEY: z.string().optional().default(''),
  RESEND_FROM_EMAIL: z.string().optional().default(''),
  EXPOSE_DEV_TOKENS: bool(true),

  GOOGLE_CLIENT_ID: z.string().optional().default(''),

  YOUTUBE_CATALOG_URLS: z.string().default('https://pipedapi.kavin.rocks,https://inv.nadeko.net'),
  YOUTUBE_CATALOG_TIMEOUT_MS: int(6000, 500),
  YOUTUBE_SCRAPE_FALLBACK: bool(true),
  YOUTUBE_EMBED_HOST: z.string().default('www.youtube-nocookie.com'),

  RATE_LIMIT_WINDOW_MS: int(60000, 1000),
  RATE_LIMIT_MAX: int(300, 1),
  AUTH_RATE_LIMIT_MAX: int(20, 1),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // Fail fast with a readable message; never print secret values.
  const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n');
  // eslint-disable-next-line no-console
  console.error(`[config] Invalid environment:\n${issues}`);
  process.exit(1);
}

const raw = parsed.data;
const isProd = raw.NODE_ENV === 'production';

if (isProd) {
  const weak: string[] = [];
  if (raw.JWT_ACCESS_SECRET.includes('change-me')) weak.push('JWT_ACCESS_SECRET');
  if (raw.JWT_REFRESH_SECRET.includes('change-me')) weak.push('JWT_REFRESH_SECRET');
  if (weak.length) {
    // eslint-disable-next-line no-console
    console.error(`[config] Refusing to start in production with default secrets: ${weak.join(', ')}`);
    process.exit(1);
  }
}

export const env = {
  ...raw,
  isProd,
  isTest: raw.NODE_ENV === 'test',
  corsOrigins: raw.CORS_ORIGINS === '*' ? '*' : raw.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
  catalogUrls: raw.YOUTUBE_CATALOG_URLS.split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean),
  maxUploadBytes: raw.MAX_UPLOAD_MB * 1024 * 1024,
  exposeDevTokens: !isProd && raw.EXPOSE_DEV_TOKENS,
};

export type AppEnv = typeof env;
