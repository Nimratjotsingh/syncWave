import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import multer from 'multer';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { unsupportedMedia } from '../utils/errors';

export interface StoredFile {
  url: string;
  publicId?: string;
  size: number;
  mime: string;
  name: string;
}

const IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const AUDIO_MIMES = [
  'audio/mpeg',
  'audio/mp4',
  'audio/aac',
  'audio/ogg',
  'audio/webm',
  'audio/wav',
  'audio/x-m4a',
  'audio/m4a',
];
const VIDEO_MIMES = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v'];
const DOC_MIMES = ['application/pdf', 'text/plain', 'application/zip'];

export const ALLOWED_MIMES = new Set([...IMAGE_MIMES, ...AUDIO_MIMES, ...VIDEO_MIMES, ...DOC_MIMES]);

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.maxUploadBytes, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIMES.has(file.mimetype)) {
      cb(unsupportedMedia(`Unsupported file type: ${file.mimetype}`));
      return;
    }
    cb(null, true);
  },
});

export type UploadKind = 'image' | 'audio' | 'video' | 'file';

export function kindForMime(mime: string): UploadKind {
  if (IMAGE_MIMES.includes(mime)) return 'image';
  if (AUDIO_MIMES.includes(mime)) return 'audio';
  if (VIDEO_MIMES.includes(mime)) return 'video';
  return 'file';
}

const extensionFor = (original: string, mime: string): string => {
  const ext = path.extname(original).toLowerCase().replace(/[^.a-z0-9]/g, '');
  if (ext) return ext;
  const map: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/gif': '.gif',
    'audio/mpeg': '.mp3',
    'audio/mp4': '.m4a',
    'audio/x-m4a': '.m4a',
    'audio/m4a': '.m4a',
    'audio/aac': '.aac',
    'audio/ogg': '.ogg',
    'audio/webm': '.weba',
    'audio/wav': '.wav',
    'video/mp4': '.mp4',
    'video/webm': '.webm',
    'video/quicktime': '.mov',
    'application/pdf': '.pdf',
    'text/plain': '.txt',
  };
  return map[mime] ?? '';
};

/** Random, non-guessable object name; the original name is stored separately. */
function objectKey(ownerId: string, kind: UploadKind, original: string, mime: string): string {
  const id = crypto.randomBytes(12).toString('hex');
  return `${kind}/${ownerId}/${Date.now()}-${id}${extensionFor(original, mime)}`;
}

async function uploadDisk(
  file: Express.Multer.File,
  ownerId: string,
  kind: UploadKind,
): Promise<StoredFile> {
  const absDir = path.resolve(env.UPLOAD_DIR);
  const key = objectKey(ownerId, kind, file.originalname, file.mimetype);
  const target = path.join(absDir, key);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, file.buffer, { mode: 0o644 });
  return {
    url: `${env.PUBLIC_URL.replace(/\/$/, '')}/uploads/${key}`,
    publicId: key,
    size: file.size,
    mime: file.mimetype,
    name: file.originalname,
  };
}

async function uploadCloudinary(
  file: Express.Multer.File,
  ownerId: string,
  kind: UploadKind,
): Promise<StoredFile> {
  if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
    throw new Error('Cloudinary is not configured');
  }
  // Optional dependency: apps using disk storage never need it installed.
  let cloudinary: {
    v2: {
      config: (opts: Record<string, unknown>) => void;
      uploader: {
        upload_stream: (
          opts: Record<string, unknown>,
          cb: (err: unknown, result?: { secure_url?: string; public_id?: string }) => void,
        ) => { end: (buffer: Buffer) => void };
      };
    };
  };
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    cloudinary = require('cloudinary');
  } catch {
    throw new Error('STORAGE_DRIVER=cloudinary requires `npm i cloudinary`');
  }
  cloudinary.v2.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
  });
  return new Promise<StoredFile>((resolve, reject) => {
    const stream = cloudinary.v2.uploader.upload_stream(
      {
        folder: `${env.CLOUDINARY_FOLDER}/${kind}`,
        resource_type: kind === 'file' ? 'raw' : kind === 'image' ? 'image' : 'video',
        public_id: `${ownerId}-${Date.now()}`,
      },
      (err, result) => {
        if (err || !result?.secure_url) {
          reject(err ?? new Error('Cloudinary upload failed'));
          return;
        }
        resolve({
          url: result.secure_url,
          publicId: result.public_id,
          size: file.size,
          mime: file.mimetype,
          name: file.originalname,
        });
      },
    );
    stream.end(file.buffer);
  });
}

async function uploadS3(
  file: Express.Multer.File,
  ownerId: string,
  kind: UploadKind,
): Promise<StoredFile> {
  if (!env.S3_BUCKET || !env.S3_ACCESS_KEY_ID || !env.S3_SECRET_ACCESS_KEY) {
    throw new Error('S3 is not configured');
  }
  let sdk: {
    S3Client: new (opts: Record<string, unknown>) => { send: (cmd: unknown) => Promise<unknown> };
    PutObjectCommand: new (opts: Record<string, unknown>) => unknown;
  };
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    sdk = require('@aws-sdk/client-s3');
  } catch {
    throw new Error('STORAGE_DRIVER=s3 requires `npm i @aws-sdk/client-s3`');
  }
  const key = objectKey(ownerId, kind, file.originalname, file.mimetype);
  const client = new sdk.S3Client({
    region: env.S3_REGION,
    endpoint: env.S3_ENDPOINT || undefined,
    forcePathStyle: Boolean(env.S3_ENDPOINT),
    credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
  });
  await client.send(
    new sdk.PutObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: key,
      Body: file.buffer,
      ContentType: file.mimetype,
    }),
  );
  const base = env.S3_PUBLIC_URL || `${env.S3_ENDPOINT}/${env.S3_BUCKET}`;
  return {
    url: `${base.replace(/\/$/, '')}/${key}`,
    publicId: key,
    size: file.size,
    mime: file.mimetype,
    name: file.originalname,
  };
}

export async function storeFile(
  file: Express.Multer.File,
  ownerId: string,
): Promise<StoredFile> {
  if (!file) throw unsupportedMedia('No file provided');
  const kind = kindForMime(file.mimetype);
  switch (env.STORAGE_DRIVER) {
    case 'cloudinary':
      return uploadCloudinary(file, ownerId, kind);
    case 's3':
      return uploadS3(file, ownerId, kind);
    case 'disk':
    default:
      return uploadDisk(file, ownerId, kind);
  }
}

export async function deleteStoredFile(publicId?: string, kind: UploadKind = 'file'): Promise<void> {
  if (!publicId) return;
  if (env.STORAGE_DRIVER === 'disk') {
    try {
      const target = path.resolve(env.UPLOAD_DIR, publicId);
      if (target.startsWith(path.resolve(env.UPLOAD_DIR))) await fs.unlink(target);
    } catch (err) {
      logger.debug({ err: (err as Error).message }, 'Could not delete local upload');
    }
  }
}
