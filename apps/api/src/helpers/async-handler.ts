import type { NextFunction, Request, RequestHandler, Response } from 'express';

/**
 * Wraps sync or async Express handlers and forwards any thrown error (`ApiError`,
 * `ZodError`, or unexpected exceptions) directly to `createApiErrorHandler`.
 */
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void> | void,
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
