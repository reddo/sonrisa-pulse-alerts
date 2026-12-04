import type { DbClient } from '@sonrisa/db';
import type { AppDependencies } from '../context.ts';
import { API_ERROR_CODES, ApiError } from '../errors/api-error.ts';

/**
 * Returns the initialized `DbClient` from `AppDependencies` or throws a typed `503 DB_UNAVAILABLE`.
 */
export function requireDb(deps: AppDependencies): DbClient {
  if (!deps.db) {
    throw ApiError.serviceUnavailable(
      API_ERROR_CODES.DB_UNAVAILABLE,
      'Database connection is not initialized.',
    );
  }
  return deps.db;
}
