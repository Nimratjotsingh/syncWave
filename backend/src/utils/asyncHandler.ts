import type { RequestHandler, Response } from 'express';
import type { NextFunction, Request } from '../types/http';

/**
 * Wraps an async route so rejected promises reach the error middleware.
 *
 * Express types `req.params` as `string | string[]`; see `types/http`. The cast
 * is the single place where the wider Express request becomes the narrower one.
 */
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req as unknown as Request, res, next)).catch(next);
  };
}
