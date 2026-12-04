import type { RequestHandler } from 'express';
import { and, eq, isNull, serviceApiKeys, sha256Hex } from '@sonrisa/db';
import type { AppDependencies } from '../context.js';
import { API_ERROR_CODES, ApiError } from '../errors/api-error.js';
import { asyncHandler, requireDb } from '../http/route-helpers.js';

/**
 * Authenticates independent channel/integration consumers strictly via scoped
 * `Authorization: Bearer spa_svc_...` service tokens. Rejects user Google OAuth cookies.
 */
export function createRequireServiceToken(deps: AppDependencies): RequestHandler {
  return asyncHandler(async (req, _res, next) => {
    const authHeader = req.header('authorization');

    if (!authHeader) {
      if (deps.cookies.hasSessionCookie(req)) {
        throw ApiError.forbidden(
          API_ERROR_CODES.USER_OAUTH_SESSION_NOT_ALLOWED,
          'Integration endpoints require a scoped Bearer service token (never user Google OAuth sessions).',
        );
      }
      throw ApiError.unauthorized(
        API_ERROR_CODES.MISSING_SERVICE_TOKEN,
        'Authorization: Bearer <service_token> header is required.',
      );
    }

    const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
    const rawKey = match?.[1];
    if (!rawKey || !rawKey.startsWith('spa_svc_')) {
      throw ApiError.unauthorized(
        API_ERROR_CODES.INVALID_SERVICE_TOKEN_FORMAT,
        'Expected a Bearer spa_svc_... service token.',
      );
    }

    const db = requireDb(deps);
    const keyHash = sha256Hex(rawKey);
    const [keyRecord] = await db
      .select()
      .from(serviceApiKeys)
      .where(and(eq(serviceApiKeys.keyHash, keyHash), isNull(serviceApiKeys.revokedAt)))
      .limit(1);

    if (!keyRecord) {
      throw ApiError.unauthorized(
        API_ERROR_CODES.INVALID_OR_REVOKED_SERVICE_TOKEN,
        'Service token is invalid or has been revoked.',
      );
    }

    void db
      .update(serviceApiKeys)
      .set({ lastUsedAt: new Date() })
      .where(eq(serviceApiKeys.id, keyRecord.id))
      .catch(() => undefined);

    req.serviceKey = {
      id: keyRecord.id,
      name: keyRecord.name,
      scopes: keyRecord.scopes,
      workspaceId: keyRecord.workspaceId,
    };
    next();
  });
}

