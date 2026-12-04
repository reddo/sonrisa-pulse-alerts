import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import type { RuntimeEnv } from '@sonrisa/shared';
import { AccessNotProvisionedError } from '../auth/session.service.ts';
import { API_ERROR_CODES, ApiError } from './api-error.ts';

export interface ApiErrorHandler {
  readonly notFound: RequestHandler;
  readonly handle: ErrorRequestHandler;
}

/**
 * Functional Express error-handling factory normalizing `ApiError`, `ZodError`,
 * `AccessNotProvisionedError`, 404 fallbacks, and unexpected 500 server errors
 * into a single JSON error envelope while shielding internal error messages in production.
 */
export function createApiErrorHandler(
  runtimeEnv: RuntimeEnv,
  logger: Pick<Console, 'error'> = console,
): ApiErrorHandler {
  const notFound: RequestHandler = (req, _res, next) => {
    next(
      ApiError.notFound(
        API_ERROR_CODES.ROUTE_NOT_FOUND,
        `No API route matches ${req.method} ${req.originalUrl}`,
      ),
    );
  };

  const handle: ErrorRequestHandler = (err, _req, res, _next) => {
    if (err instanceof ApiError) {
      res.status(err.statusCode).json(err.toResponseBody());
      return;
    }

    if (err instanceof ZodError) {
      const validationErr = ApiError.validation(err);
      res.status(validationErr.statusCode).json(validationErr.toResponseBody());
      return;
    }

    if (err instanceof AccessNotProvisionedError) {
      const forbiddenErr = ApiError.forbidden(
        API_ERROR_CODES.ACCESS_NOT_PROVISIONED,
        err.message,
        { email: err.email },
      );
      res.status(forbiddenErr.statusCode).json(forbiddenErr.toResponseBody());
      return;
    }

    logger.error('[@sonrisa/api] Unhandled error:', err);

    const safeMessage =
      !runtimeEnv.isProduction() && err instanceof Error
        ? err.message
        : 'Unexpected server error';

    res.status(500).json({
      code: API_ERROR_CODES.INTERNAL_SERVER_ERROR,
      error: safeMessage,
    });
  };

  return {
    notFound,
    handle,
  };
}
