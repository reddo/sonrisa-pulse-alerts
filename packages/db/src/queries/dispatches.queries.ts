import {
  and,
  asc,
  desc,
  eq,
  inArray,
  lte,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type {
  LeasedDispatchItem,
  ReportDispatchOutcome,
} from '@sonrisa/shared';
import type { DbClient } from '../client.ts';
import {
  alertDispatches,
  channelDestinations,
  type AlertDispatchRow,
} from '../schema.ts';

export const MAX_DELIVERY_ATTEMPTS = 5;

export interface ClaimDispatchesParams {
  channelType: string;
  batchSize: number;
  leaseSeconds: number;
  leasedByKeyId: string;
  workspaceId: string | null;
}

/**
 * Atomically claims due `alert_dispatches` for an independent channel consumer
 * using Drizzle ORM's native transaction + `FOR UPDATE SKIP LOCKED` builder.
 */
export async function claimDueDispatchesAtomically(
  db: DbClient,
  params: ClaimDispatchesParams,
): Promise<LeasedDispatchItem[]> {
  return db.transaction(async (tx) => {
    const now = new Date();
    const leaseExpiresAt = new Date(now.getTime() + params.leaseSeconds * 1000);

    const conditions: SQL[] = [
      eq(alertDispatches.channelType, params.channelType),
      eq(channelDestinations.enabled, true),
      or(
        and(
          inArray(alertDispatches.status, ['queued', 'retryable_failure']),
          lte(alertDispatches.scheduledFor, now),
        ),
        and(
          eq(alertDispatches.status, 'leased'),
          lte(alertDispatches.leaseExpiresAt, now),
        ),
      )!,
    ];

    if (params.workspaceId) {
      conditions.push(eq(alertDispatches.workspaceId, params.workspaceId));
    }

    const dueRows = await tx
      .select({
        dispatchId: alertDispatches.id,
      })
      .from(alertDispatches)
      .innerJoin(
        channelDestinations,
        eq(alertDispatches.destinationId, channelDestinations.id),
      )
      .where(and(...conditions))
      .orderBy(desc(alertDispatches.severityPriority), asc(alertDispatches.scheduledFor))
      .limit(params.batchSize)
      .for('update', { of: alertDispatches, skipLocked: true });

    if (dueRows.length === 0) {
      return [];
    }

    const claimedIds = dueRows.map((r) => r.dispatchId);

    await tx
      .update(alertDispatches)
      .set({
        status: 'leased',
        leaseExpiresAt,
        leasedByKeyId: params.leasedByKeyId,
        attemptCount: sql`${alertDispatches.attemptCount} + 1`,
        updatedAt: now,
      })
      .where(inArray(alertDispatches.id, claimedIds));

    const leasedJoined = await tx
      .select({
        dispatch: alertDispatches,
        destination: channelDestinations,
      })
      .from(alertDispatches)
      .innerJoin(
        channelDestinations,
        eq(alertDispatches.destinationId, channelDestinations.id),
      )
      .where(inArray(alertDispatches.id, claimedIds))
      .orderBy(desc(alertDispatches.severityPriority), asc(alertDispatches.scheduledFor));

    return leasedJoined.map(({ dispatch, destination }) => ({
      dispatchId: dispatch.id,
      attemptCount: dispatch.attemptCount,
      leaseExpiresAt: (dispatch.leaseExpiresAt ?? leaseExpiresAt).toISOString(),
      payload: dispatch.payloadSnapshot,
      destination: {
        id: destination.id,
        workspaceId: destination.workspaceId,
        channelType: destination.channelType,
        label: destination.label,
        enabled: destination.enabled,
        config: destination.config,
        failureReason: destination.failureReason,
        verifiedAt: destination.verifiedAt ? destination.verifiedAt.toISOString() : null,
        createdAt: destination.createdAt.toISOString(),
        updatedAt: destination.updatedAt.toISOString(),
      },
    }));
  });
}

/**
 * Records a delivery outcome (`sent`, `retryable_failure`, or `permanent_failure`)
 * reported by an independent channel consumer inside an atomic DB transaction.
 */
export async function reportDispatchDeliveryOutcome(
  db: DbClient,
  existing: AlertDispatchRow,
  outcome: ReportDispatchOutcome,
): Promise<AlertDispatchRow> {
  return db.transaction(async (tx) => {
    const now = new Date();

    if (outcome.status === 'sent') {
      const [updated] = await tx
        .update(alertDispatches)
        .set({
          status: 'sent',
          sentAt: now,
          leaseExpiresAt: null,
          providerMessageId: outcome.providerMessageId ?? null,
          errorCode: null,
          errorMessage: null,
          devPreview: outcome.devPreview ?? null,
          updatedAt: now,
        })
        .where(eq(alertDispatches.id, existing.id))
        .returning();

      await tx
        .update(channelDestinations)
        .set({ failureReason: null, verifiedAt: now, updatedAt: now })
        .where(eq(channelDestinations.id, existing.destinationId));

      return updated!;
    }

    if (outcome.status === 'retryable_failure' && existing.attemptCount < MAX_DELIVERY_ATTEMPTS) {
      const computedBackoff = Math.min(
        900,
        15 * Math.pow(2, Math.max(0, existing.attemptCount - 1)),
      );
      const delaySeconds = outcome.retryAfterSeconds ?? computedBackoff;
      const nextScheduledFor = new Date(now.getTime() + delaySeconds * 1000);

      const [updated] = await tx
        .update(alertDispatches)
        .set({
          status: 'retryable_failure',
          scheduledFor: nextScheduledFor,
          leaseExpiresAt: null,
          errorCode: outcome.errorCode ?? 'RETRYABLE_ERROR',
          errorMessage: outcome.errorMessage ?? 'Transient channel delivery failure',
          updatedAt: now,
        })
        .where(eq(alertDispatches.id, existing.id))
        .returning();

      return updated!;
    }

    const finalErrorCode =
      outcome.errorCode ??
      (outcome.status === 'retryable_failure' ? 'MAX_RETRIES_EXCEEDED' : 'PERMANENT_FAILURE');
    const finalErrorMessage =
      outcome.errorMessage ?? 'Permanent channel configuration or authorization failure';

    const [updated] = await tx
      .update(alertDispatches)
      .set({
        status: 'permanent_failure',
        leaseExpiresAt: null,
        errorCode: finalErrorCode,
        errorMessage: finalErrorMessage,
        updatedAt: now,
      })
      .where(eq(alertDispatches.id, existing.id))
      .returning();

    await tx
      .update(channelDestinations)
      .set({
        failureReason: `${finalErrorCode}: ${finalErrorMessage}`,
        updatedAt: now,
      })
      .where(eq(channelDestinations.id, existing.destinationId));

    return updated!;
  });
}
