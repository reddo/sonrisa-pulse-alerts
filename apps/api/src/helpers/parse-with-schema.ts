import type { z } from 'zod';
import { API_ERROR_CODES, ApiError, type ApiErrorCode } from '../errors/api-error.ts';

/**
 * Validates `input` against a Zod 4 schema via `safeParse`, throwing a typed `400` `ApiError` on failure.
 */
export function parseWithSchema<TSchema extends z.ZodType>(
  schema: TSchema,
  input: unknown,
  errorCode: ApiErrorCode = API_ERROR_CODES.VALIDATION_ERROR,
): z.output<TSchema> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw ApiError.validation(result.error, errorCode);
  }
  return result.data;
}
