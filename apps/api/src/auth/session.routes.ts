import { Router } from 'express';
import { z } from 'zod';
import { appSessions, eq, sha256Hex } from '@sonrisa/db';
import type { AppDependencies } from '../context.js';
import { API_ERROR_CODES, ApiError } from '../errors/api-error.js';
import { asyncHandler, parseWithSchema, requireDb } from '../http/route-helpers.js';
import { createRequireAuth } from './middleware.js';
import { resolveAuthenticatedSession } from './session.service.js';

const SwitchWorkspaceBodySchema = z.object({
  workspaceId: z.string().uuid(),
});

export function createSessionRouter(deps: AppDependencies): Router {
  const router = Router();
  const requireAuth = createRequireAuth(deps);

  router.get('/config', (_req, res) => {
    res.json({
      googleOAuthConfigured: deps.runtimeEnv.isGoogleOAuthConfigured(),
      devBypassEnabled: deps.runtimeEnv.isDevAuthBypassAllowed(),
    });
  });

  router.get('/me', requireAuth, (req, res) => {
    res.json({ session: req.auth });
  });

  router.post(
    '/switch-workspace',
    requireAuth,
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const { workspaceId } = parseWithSchema(SwitchWorkspaceBodySchema, req.body);

      const targetMembership = req.auth!.memberships.find((m) => m.workspaceId === workspaceId);
      if (!targetMembership) {
        throw ApiError.forbidden(
          API_ERROR_CODES.WORKSPACE_ACCESS_DENIED,
          'You are not a member of the requested workspace.',
        );
      }

      const rawToken = deps.cookies.extractSessionToken(req);
      if (!rawToken) {
        throw ApiError.unauthorized(API_ERROR_CODES.UNAUTHENTICATED, 'Missing session token.');
      }

      await db
        .update(appSessions)
        .set({ activeWorkspaceId: targetMembership.workspaceId })
        .where(eq(appSessions.id, sha256Hex(rawToken)));

      const updated = await resolveAuthenticatedSession(db, rawToken, deps.runtimeEnv);
      res.json({ session: updated });
    }),
  );

  router.post(
    '/logout',
    asyncHandler(async (req, res) => {
      const rawToken = deps.cookies.extractSessionToken(req);
      if (rawToken && deps.db) {
        await deps.db.delete(appSessions).where(eq(appSessions.id, sha256Hex(rawToken)));
      }
      deps.cookies.clearSession(res);
      res.json({ ok: true });
    }),
  );

  return router;
}
