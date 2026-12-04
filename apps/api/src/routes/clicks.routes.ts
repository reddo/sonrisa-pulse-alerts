import { Router } from 'express';
import { eq, linkClicks, trackedLinks } from '@sonrisa/db';
import type { AppDependencies } from '../context.ts';
import { API_ERROR_CODES, ApiError } from '../errors/api-error.ts';
import { asyncHandler } from '../helpers/async-handler.ts';
import { requireParam } from '../helpers/http-params.ts';
import { requireDb } from '../helpers/require-db.ts';

/**
 * Lightweight Click Tracking (`GET /api/v1/alerts/clicks/:clickToken`)
 * Records non-PII telemetry mapped to alert_id, event_id, source_id, rule_id,
 * workspace_id, and channel asynchronously before issuing an immediate 302 redirect.
 */
export function createClicksRouter(deps: AppDependencies): Router {
  const router = Router();

  router.get(
    '/:clickToken',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const clickToken = requireParam(req, 'clickToken');

      const [tracked] = await db
        .select()
        .from(trackedLinks)
        .where(eq(trackedLinks.clickToken, clickToken))
        .limit(1);

      if (!tracked) {
        throw ApiError.notFound(
          API_ERROR_CODES.CLICK_TOKEN_NOT_FOUND,
          'Tracked link not found.',
        );
      }

      void db
        .insert(linkClicks)
        .values({
          clickToken: tracked.clickToken,
          alertId: tracked.alertId,
          eventId: tracked.eventId,
          sourceId: tracked.sourceId,
          ruleId: tracked.ruleId,
          workspaceId: tracked.workspaceId,
          channel: tracked.channel,
        })
        .catch((err) => {
          console.error('[@sonrisa/api:clicks] Failed to record click telemetry:', err);
        });

      res.redirect(302, tracked.targetUrl);
    }),
  );

  return router;
}
