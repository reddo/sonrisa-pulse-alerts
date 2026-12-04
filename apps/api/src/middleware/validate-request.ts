import type { RequestHandler } from 'express';
import type { z } from 'zod';
import { API_ERROR_CODES, ApiError, type ApiErrorCode } from '../errors/api-error.ts';

export interface RequestValidationSchemas {
  body?: z.ZodType;
  query?: z.ZodType;
  params?: z.ZodType;
  errorCode?: ApiErrorCode;
}

/**
 * Reusable Express boundary validation middleware parsing `body`, `query`, and/or `params`
 * with Zod 4 `safeParseAsync` and forwarding structured `ApiError`s on failure.
 */
export function validateRequest(schemas: RequestValidationSchemas): RequestHandler {
  const errorCode = schemas.errorCode ?? API_ERROR_CODES.VALIDATION_ERROR;

  return async (req, _res, next) => {
    try {
      if (schemas.params) {
        const parsedParams = await schemas.params.safeParseAsync(req.params);
        if (!parsedParams.success) {
          next(ApiError.validation(parsedParams.error, errorCode));
          return;
        }
        req.params = parsedParams.data as typeof req.params;
      }

      if (schemas.query) {
        const parsedQuery = await schemas.query.safeParseAsync(req.query);
        if (!parsedQuery.success) {
          next(ApiError.validation(parsedQuery.error, errorCode));
          return;
        }
      }

      if (schemas.body) {
        const parsedBody = await schemas.body.safeParseAsync(req.body);
        if (!parsedBody.success) {
          next(ApiError.validation(parsedBody.error, errorCode));
          return;
        }
        req.body = parsedBody.data;
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}
