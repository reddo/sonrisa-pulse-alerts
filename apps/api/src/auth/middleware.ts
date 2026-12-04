import type { Request, RequestHandler } from 'express';
import type { EffectiveUserRole } from '@sonrisa/shared';
import type { AppDependencies } from '../context.js';
import { API_ERROR_CODES, ApiError } from '../errors/api-error.js';
import { resolveAuthenticatedSession } from './session.service.js';

export function getEffectiveActorRole(req: Request): EffectiveUserRole {
  if (!req.auth) {
    return 'member';
  }
  if (req.auth.user.isOpsAdmin) {
    return 'ops_admin';
  }
  return req.auth.activeWorkspace.role;
}

/**
 * Enforces Google OAuth / pre-provisioned user session on user & admin routes.
 * Explicitly rejects `Bearer spa_svc_...` service tokens so channel integrations
 * and human user sessions stay strictly separated.
 */
export function createRequireAuth(deps: AppDependencies): RequestHandler {
  return async (req, _res, next) => {
    try {
      const authHeader = req.header('authorization');
      if (authHeader && authHeader.toLowerCase().startsWith('bearer spa_svc_')) {
        throw ApiError.forbidden(
          API_ERROR_CODES.SERVICE_TOKEN_NOT_ALLOWED_ON_USER_ROUTE,
          'Scoped service tokens can only access /api/v1/integrations/* endpoints.',
        );
      }

      if (!deps.db) {
        throw ApiError.serviceUnavailable(
          API_ERROR_CODES.DB_UNAVAILABLE,
          'Database connection is not initialized.',
        );
      }

      const rawToken = deps.cookies.extractSessionToken(req);
      if (!rawToken) {
        throw ApiError.unauthorized(
          API_ERROR_CODES.UNAUTHENTICATED,
          'Authentication required.',
        );
      }

      const session = await resolveAuthenticatedSession(deps.db, rawToken, deps.runtimeEnv);
      if (!session) {
        throw ApiError.unauthorized(
          API_ERROR_CODES.SESSION_EXPIRED,
          'Invalid or expired session.',
        );
      }

      req.auth = session;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export const requireWorkspaceAdmin: RequestHandler = (req, _res, next) => {
  if (!req.auth) {
    next(ApiError.unauthorized(API_ERROR_CODES.UNAUTHENTICATED, 'Authentication required.'));
    return;
  }
  if (!req.auth.user.isOpsAdmin && req.auth.activeWorkspace.role !== 'workspace_admin') {
    next(
      ApiError.forbidden(
        API_ERROR_CODES.FORBIDDEN_WORKSPACE_ADMIN_REQUIRED,
        'Workspace Admin or Ops Admin permissions are required for this action.',
      ),
    );
    return;
  }
  next();
};

export const requireOpsAdmin: RequestHandler = (req, _res, next) => {
  if (!req.auth) {
    next(ApiError.unauthorized(API_ERROR_CODES.UNAUTHENTICATED, 'Authentication required.'));
    return;
  }
  if (!req.auth.user.isOpsAdmin) {
    next(
      ApiError.forbidden(
        API_ERROR_CODES.FORBIDDEN_OPS_ADMIN_REQUIRED,
        'Platform Ops Admin permissions are required for global governance actions.',
      ),
    );
    return;
  }
  next();
};
