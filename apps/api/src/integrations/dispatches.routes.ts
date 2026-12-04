import { Router } from 'express';
import {
  alertDispatches,
  claimDueDispatchesAtomically,
  eq,
  reportDispatchDeliveryOutcome,
} from '@sonrisa/db';
import {
  ClaimDispatchesRequestSchema,
  ReportDispatchOutcomeSchema,
} from '@sonrisa/shared';
import type { AppDependencies } from '../context.js';
import { API_ERROR_CODES, ApiError } from '../errors/api-error.js';
import {
  asyncHandler,
  parseWithSchema,
  requireDb,
  requireParam,
} from '../http/route-helpers.js';
import { canReportOutcome, hasConsumeScopeForChannel } from './scopes.js';

export function createIntegrationDispatchesRouter(deps: AppDependencies): Router {
  const router = Router();

  /**
   * POST /api/v1/integrations/dispatches/claim
   * Atomically leases due dispatches for `channelType` via `@sonrisa/db`'s
   * Drizzle `FOR UPDATE SKIP LOCKED` query module.
   */
  router.post(
    '/dispatches/claim',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const serviceKey = req.serviceKey!;
      const { channelType, batchSize, leaseSeconds } = parseWithSchema(
        ClaimDispatchesRequestSchema,
        req.body,
      );

      if (!hasConsumeScopeForChannel(serviceKey.scopes, channelType)) {
        throw ApiError.forbidden(
          API_ERROR_CODES.INSUFFICIENT_SERVICE_KEY_SCOPE,
          `Service token lacks permission to consume "${channelType}" dispatches.`,
        );
      }

      const dispatches = await claimDueDispatchesAtomically(db, {
        channelType,
        batchSize,
        leaseSeconds,
        leasedByKeyId: serviceKey.id,
        workspaceId: serviceKey.workspaceId,
      });

      res.json({ dispatches });
    }),
  );

  /**
   * POST /api/v1/integrations/dispatches/:dispatchId/report
   * Records `sent`, schedules exponential backoff for `retryable_failure`,
   * or flags broken destinations on `permanent_failure`.
   */
  router.post(
    '/dispatches/:dispatchId/report',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const serviceKey = req.serviceKey!;
      const dispatchId = requireParam(req, 'dispatchId');
      const outcome = parseWithSchema(ReportDispatchOutcomeSchema, req.body);

      const [existing] = await db
        .select()
        .from(alertDispatches)
        .where(eq(alertDispatches.id, dispatchId))
        .limit(1);

      if (!existing) {
        throw ApiError.notFound(API_ERROR_CODES.DISPATCH_NOT_FOUND, 'Dispatch not found.');
      }

      if (serviceKey.workspaceId && existing.workspaceId !== serviceKey.workspaceId) {
        throw ApiError.forbidden(
          API_ERROR_CODES.WORKSPACE_SCOPE_MISMATCH,
          'Service token is not authorized for this dispatch workspace.',
        );
      }

      if (!canReportOutcome(serviceKey.scopes, existing.channelType)) {
        throw ApiError.forbidden(
          API_ERROR_CODES.INSUFFICIENT_SERVICE_KEY_SCOPE,
          `Service token cannot report outcomes for "${existing.channelType}".`,
        );
      }

      const updated = await reportDispatchDeliveryOutcome(db, existing, outcome);
      res.json({ dispatch: updated });
    }),
  );

  return router;
}

