import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { AppError, validationError } from '../utils/errors';

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    success: false,
    error: { code: 'NOT_FOUND', message: `Route ${req.method} ${req.path} not found` },
  });
}

function mapMongoError(err: unknown): AppError | null {
  const e = err as { name?: string; code?: number; keyValue?: Record<string, unknown> };
  if (e?.name === 'CastError') {
    return new AppError(400, 'BAD_REQUEST', 'Malformed identifier');
  }
  if (e?.code === 11000) {
    const field = Object.keys(e.keyValue ?? {})[0] ?? 'value';
    return new AppError(409, 'CONFLICT', `That ${field} is already taken`);
  }
  if (e?.name === 'ValidationError') {
    return new AppError(400, 'VALIDATION_ERROR', 'Data failed validation', {
      message: (err as Error).message,
    });
  }
  return null;
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  let appError: AppError;

  if (err instanceof AppError) appError = err;
  else if (err instanceof ZodError) {
    appError = validationError('Invalid input', {
      fields: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  } else if (err instanceof multer.MulterError) {
    appError =
      err.code === 'LIMIT_FILE_SIZE'
        ? new AppError(413, 'PAYLOAD_TOO_LARGE', `File exceeds ${env.MAX_UPLOAD_MB}MB limit`)
        : new AppError(400, 'BAD_REQUEST', `Upload rejected: ${err.code}`);
  } else {
    appError = mapMongoError(err) ?? new AppError(500, 'INTERNAL', 'Something went wrong');
  }

  if (appError.statusCode >= 500) {
    logger.error(
      { err, reqId: req.headers['x-request-id'], path: req.path, method: req.method },
      'Unhandled request error',
    );
  } else {
    logger.debug({ path: req.path, code: appError.code, message: appError.message }, 'Request rejected');
  }

  const body: Record<string, unknown> = {
    success: false,
    error: {
      code: appError.code,
      message: appError.expose ? appError.message : 'Something went wrong',
    },
  };
  if (appError.expose && appError.details) body.error = { ...body.error as object, details: appError.details };
  if (!env.isProd && appError.statusCode >= 500) {
    (body.error as Record<string, unknown>).stack = (err as Error)?.stack;
  }

  res.status(appError.statusCode).json(body);
}
