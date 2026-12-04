import type { Request } from 'express';
import { API_ERROR_CODES, ApiError } from '../errors/api-error.ts';

/**
 * Parses a bounded positive integer limit from query parameters.
 */
export function parsePaginationLimit(
  raw: unknown,
  defaultLimit = 50,
  maxLimit = 200,
): number {
  const num = Number(raw ?? defaultLimit);
  if (!Number.isFinite(num) || num <= 0) {
    return defaultLimit;
  }
  return Math.min(Math.floor(num), maxLimit);
}

/**
 * Extracts a required route parameter or throws `400 BAD_REQUEST`.
 */
export function requireParam(req: Request, paramName: string): string {
  const raw = req.params[paramName];
  const val = typeof raw === 'string' ? raw.trim() : undefined;
  if (!val) {
    throw ApiError.badRequest(
      API_ERROR_CODES.BAD_REQUEST,
      `Missing required route parameter "${paramName}".`,
    );
  }
  return val;
}
