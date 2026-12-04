import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { ZodType, ZodTypeDef } from 'zod';
import { recordAdminAuditLog, type DbClient } from '@sonrisa/db';
import type { AuditEntityType } from '@sonrisa/shared';
import type { AppDependencies } from '../context.js';
import { getEffectiveActorRole } from '../auth/middleware.js';
import { API_ERROR_CODES, ApiError, type ApiErrorCode } from '../errors/api-error.js';

/**
 * Wraps sync or async Express handlers and forwards any thrown error (`ApiError`,
 * `ZodError`, or unexpected exceptions) directly to `ApiErrorHandler`.
 */
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void> | void,
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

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

/**
 * Validates `input` against a Zod schema, throwing a typed `400` `ApiError` on failure.
 */
export function parseWithSchema<Output, Def extends ZodTypeDef = ZodTypeDef, Input = Output>(
  schema: ZodType<Output, Def, Input>,
  input: unknown,
  errorCode: ApiErrorCode = API_ERROR_CODES.VALIDATION_ERROR,
): Output {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw ApiError.validation(result.error.issues, errorCode);
  }
  return result.data;
}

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
  const val = req.params[paramName]?.trim();
  if (!val) {
    throw ApiError.badRequest(
      API_ERROR_CODES.BAD_REQUEST,
      `Missing required route parameter "${paramName}".`,
    );
  }
  return val;
}

/**
 * Shared helper recording an immutable `admin_audit_logs` entry for any admin mutation
 * using the authenticated actor and effective role on `req`.
 */
export async function auditAdminMutation(
  db: DbClient,
  req: Request,
  entry: {
    workspaceId: string | null;
    entityType: AuditEntityType;
    entityId: string;
    action: string;
    beforeState?: unknown;
    afterState?: unknown;
  },
): Promise<void> {
  await recordAdminAuditLog(db, {
    actorUserId: req.auth!.user.id,
    actorRole: getEffectiveActorRole(req),
    workspaceId: entry.workspaceId,
    entityType: entry.entityType,
    entityId: entry.entityId,
    action: entry.action,
    beforeState: (entry.beforeState as Record<string, unknown> | null) ?? null,
    afterState: (entry.afterState as Record<string, unknown> | null) ?? null,
  });
}

