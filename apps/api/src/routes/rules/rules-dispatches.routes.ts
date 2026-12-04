import { Router } from 'express';
import { alertDispatches, alertRules, channelDestinations, desc, eq } from '@sonrisa/db';
import { ListDispatchesQuerySchema } from '@sonrisa/shared';
import type { AppDependencies } from '../../context.ts';
import { asyncHandler } from '../../helpers/async-handler.ts';
import { parseWithSchema } from '../../helpers/parse-with-schema.ts';
import { requireDb } from '../../helpers/require-db.ts';

export function createRulesDispatchesRouter(deps: AppDependencies): Router {
  const router = Router();

  router.get(
    '/destinations',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const wsId = req.auth!.activeWorkspace.workspaceId;

      const destinations = await db
        .select()
        .from(channelDestinations)
        .where(eq(channelDestinations.workspaceId, wsId))
        .orderBy(desc(channelDestinations.createdAt));

      res.json({ destinations });
    }),
  );

  router.get(
    '/dispatches',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const wsId = req.auth!.activeWorkspace.workspaceId;
      const { limit } = parseWithSchema(ListDispatchesQuerySchema, req.query);

      const dispatches = await db
        .select({
          id: alertDispatches.id,
          ruleId: alertDispatches.ruleId,
          ruleName: alertRules.name,
          dedupGroupId: alertDispatches.dedupGroupId,
          eventId: alertDispatches.eventId,
          destinationId: alertDispatches.destinationId,
          destinationLabel: channelDestinations.label,
          channelType: alertDispatches.channelType,
          severity: alertDispatches.severity,
          status: alertDispatches.status,
          attemptCount: alertDispatches.attemptCount,
          scheduledFor: alertDispatches.scheduledFor,
          sentAt: alertDispatches.sentAt,
          errorCode: alertDispatches.errorCode,
          errorMessage: alertDispatches.errorMessage,
          payloadSnapshot: alertDispatches.payloadSnapshot,
          createdAt: alertDispatches.createdAt,
        })
        .from(alertDispatches)
        .innerJoin(alertRules, eq(alertDispatches.ruleId, alertRules.id))
        .innerJoin(channelDestinations, eq(alertDispatches.destinationId, channelDestinations.id))
        .where(eq(alertDispatches.workspaceId, wsId))
        .orderBy(desc(alertDispatches.createdAt))
        .limit(limit);

      res.json({ dispatches });
    }),
  );

  return router;
}
