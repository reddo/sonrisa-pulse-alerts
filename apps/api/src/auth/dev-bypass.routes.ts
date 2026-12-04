import { Router } from 'express';
import { z } from 'zod';
import { eq, users, workspaceMembers, workspaces } from '@sonrisa/db';
import { NormalizedEmailSchema } from '@sonrisa/shared';
import type { AppDependencies } from '../context.ts';
import { API_ERROR_CODES, ApiError } from '../errors/api-error.ts';
import { asyncHandler } from '../helpers/async-handler.ts';
import { parseWithSchema } from '../helpers/parse-with-schema.ts';
import { requireDb } from '../helpers/require-db.ts';
import { provisionSessionForVerifiedIdentity } from './session.service.ts';

const DevLoginBodySchema = z.object({
  email: NormalizedEmailSchema,
});

function assertDevBypassEnabled(deps: AppDependencies): void {
  if (!deps.runtimeEnv.isDevAuthBypassAllowed()) {
    throw ApiError.forbidden(
      API_ERROR_CODES.DEV_BYPASS_DISABLED,
      'AUTH_DEV_BYPASS is disabled or running in production.',
    );
  }
}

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
