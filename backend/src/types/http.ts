import type { NextFunction, Request as ExpressRequest, Response as ExpressResponse } from 'express';

/**
 * Express 5 types `req.params` as `Record<string, string | string[]>` because a
 * param can come from a repeated segment. Route params declared in a path such
 * as `/:id` are always plain strings, so the controllers and handlers here use
 * this narrower request type instead of casting at every call site.
 */
export type Request<P = Record<string, string>> = ExpressRequest<P>;
export type Response = ExpressResponse;
export type { NextFunction };
