import { Router } from 'express';
import { z } from 'zod';
import { eq, users, workspaceMembers, workspaces } from '@sonrisa/db';
import type { AppDependencies } from '../context.js';
import { API_ERROR_CODES, ApiError } from '../errors/api-error.js';
import { asyncHandler, parseWithSchema, requireDb } from '../http/route-helpers.js';
import { provisionSessionForVerifiedIdentity } from './session.service.js';

const DevLoginBodySchema = z.object({
  email: z.string().trim().email(),
});

function assertDevBypassEnabled(deps: AppDependencies): void {
  if (!deps.runtimeEnv.isDevAuthBypassAllowed()) {
    throw ApiError.forbidden(
      API_ERROR_CODES.DEV_BYPASS_DISABLED,
      'AUTH_DEV_BYPASS is disabled or running in production.',
    );
  }
}

/**
 * Opt-in local dev / E2E test authentication routes (`AUTH_DEV_BYPASS=true`).
 * Hard-blocked whenever running in production and still enforces pre-provisioned
 * `workspace_members` membership checks (`AccessNotProvisionedError` -> 403 via `ApiErrorHandler`).
 */
export function createDevBypassRouter(deps: AppDependencies): Router {
  const router = Router();

  router.get(
    '/dev-personas',
    asyncHandler(async (_req, res) => {
      assertDevBypassEnabled(deps);
      const db = requireDb(deps);

      const rows = await db
        .select({
          email: workspaceMembers.email,
          role: workspaceMembers.role,
          workspaceName: workspaces.name,
          isOpsAdmin: users.isOpsAdmin,
        })
        .from(workspaceMembers)
        .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
        .leftJoin(users, eq(workspaceMembers.email, users.email));

      res.json({
        personas: rows.map((r) => ({
          email: r.email,
          workspaceRole: r.role,
          workspaceName: r.workspaceName,
          isOpsAdmin: Boolean(r.isOpsAdmin),
        })),
      });
    }),
  );

  router.post(
    '/dev-login',
    asyncHandler(async (req, res) => {
      assertDevBypassEnabled(deps);
      const db = requireDb(deps);
      const { email } = parseWithSchema(DevLoginBodySchema, req.body);

      const provisioned = await provisionSessionForVerifiedIdentity(
        db,
        { email },
        deps.runtimeEnv,
      );
      deps.cookies.setSession(res, provisioned.rawSessionToken, provisioned.expiresAt);
      res.json({ session: provisioned.session });
    }),
  );

  return router;
}
