import { Router } from 'express';
import {
  adminAuditLogs,
  alertDispatches,
  desc,
  eq,
  queryGovernanceAndFunnelStats,
  users,
} from '@sonrisa/db';
import type { AppDependencies } from '../../context.js';
import { requireOpsAdmin } from '../../auth/middleware.js';
import {
  asyncHandler,
  parsePaginationLimit,
  requireDb,
} from '../../http/route-helpers.js';

export function createStatsAdminRouter(deps: AppDependencies): Router {
  const router = Router();

  router.get(
    '/outbox',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const wsId = req.auth!.activeWorkspace.workspaceId;

      const rows = await db
        .select()
        .from(alertDispatches)
        .where(eq(alertDispatches.workspaceId, wsId))
        .orderBy(desc(alertDispatches.updatedAt))
        .limit(50);

      res.json({
        outbox: rows.filter((r) => r.devPreview !== null),
      });
    }),
  );

  router.get(
    '/stats',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const stats = await queryGovernanceAndFunnelStats(db, {
        workspaceId: req.auth!.activeWorkspace.workspaceId,
        globalScope: req.auth!.user.isOpsAdmin && req.query.scope === 'global',
      });
      res.json(stats);
    }),
  );

  router.get(
    '/audit-logs',
    requireOpsAdmin,
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const limit = parsePaginationLimit(req.query.limit, 100, 250);

      const auditLogs = await db
        .select({
          id: adminAuditLogs.id,
          actorUserId: adminAuditLogs.actorUserId,
          actorEmail: users.email,
          actorRole: adminAuditLogs.actorRole,
          workspaceId: adminAuditLogs.workspaceId,
          entityType: adminAuditLogs.entityType,
          entityId: adminAuditLogs.entityId,
          action: adminAuditLogs.action,
          beforeState: adminAuditLogs.beforeState,
          afterState: adminAuditLogs.afterState,
          createdAt: adminAuditLogs.createdAt,
        })
        .from(adminAuditLogs)
        .leftJoin(users, eq(adminAuditLogs.actorUserId, users.id))
        .orderBy(desc(adminAuditLogs.createdAt))
        .limit(limit);

      res.json({ auditLogs });
    }),
  );

  return router;
}
