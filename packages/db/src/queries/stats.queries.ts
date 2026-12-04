import { desc, eq, sql } from 'drizzle-orm';
import type {
  PipelineFunnelStats,
  SourceGovernanceStats,
} from '@sonrisa/shared';
import type { DbClient } from '../client.ts';
import {
  alertDispatches,
  canonicalEvents,
  dedupGroups,
  linkClicks,
  sources,
} from '../schema.ts';

export interface GovernanceStatsQueryOptions {
  workspaceId: string;
  globalScope: boolean;
}

/**
 * Computes pipeline funnel telemetry and per-source CTR / licensing governance stats
 * for the Admin Stats Dashboard using Drizzle typed aggregations.
 *
 * - When `globalScope === true` (`ops_admin` global view), aggregates dispatches and
 *   link clicks across all workspaces.
 * - Otherwise scopes dispatch and click counts to `workspaceId`.
 */
export async function queryGovernanceAndFunnelStats(
  db: DbClient,
  options: GovernanceStatsQueryOptions,
): Promise<{ funnel: PipelineFunnelStats; sourceStats: SourceGovernanceStats[] }> {
  const { workspaceId, globalScope } = options;

  const [rawCountRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(canonicalEvents);

  const [dedupCountRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(dedupGroups);

  const [confirmedCountRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(dedupGroups)
    .where(eq(dedupGroups.confirmationState, 'confirmed'));

  const dispatchStatusRows = await db
    .select({
      status: alertDispatches.status,
      count: sql<number>`count(*)::int`,
    })
    .from(alertDispatches)
    .where(globalScope ? undefined : eq(alertDispatches.workspaceId, workspaceId))
    .groupBy(alertDispatches.status);

  const statusMap = new Map(dispatchStatusRows.map((r) => [r.status, r.count]));

  const [clicksCountRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(linkClicks)
    .where(globalScope ? undefined : eq(linkClicks.workspaceId, workspaceId));

  const funnel: PipelineFunnelStats = {
    rawEventsCount: rawCountRow?.count ?? 0,
    dedupGroupsCount: dedupCountRow?.count ?? 0,
    confirmedGroupsCount: confirmedCountRow?.count ?? 0,
    dispatchesQueuedCount: (statusMap.get('queued') ?? 0) + (statusMap.get('leased') ?? 0),
    dispatchesSentCount: statusMap.get('sent') ?? 0,
    dispatchesFailedCount:
      (statusMap.get('retryable_failure') ?? 0) + (statusMap.get('permanent_failure') ?? 0),
    totalLinkClicksCount: clicksCountRow?.count ?? 0,
  };

  const allSources = await db
    .select()
    .from(sources)
    .orderBy(desc(sources.weight), sources.name);

  const eventsPerSource = await db
    .select({
      sourceId: canonicalEvents.sourceId,
      rawCount: sql<number>`count(*)::int`,
      confirmedGroups: sql<number>`count(distinct case when ${canonicalEvents.confirmationState} = 'confirmed' then ${canonicalEvents.dedupGroupId} end)::int`,
    })
    .from(canonicalEvents)
    .groupBy(canonicalEvents.sourceId);

  const dispatchesPerSource = await db
    .select({
      sourceId: canonicalEvents.sourceId,
      dispatchedCount: sql<number>`count(distinct ${alertDispatches.id})::int`,
    })
    .from(alertDispatches)
    .innerJoin(canonicalEvents, eq(alertDispatches.dedupGroupId, canonicalEvents.dedupGroupId))
    .where(globalScope ? undefined : eq(alertDispatches.workspaceId, workspaceId))
    .groupBy(canonicalEvents.sourceId);

  const clicksPerSource = await db
    .select({
      sourceId: linkClicks.sourceId,
      clicksCount: sql<number>`count(*)::int`,
    })
    .from(linkClicks)
    .where(globalScope ? undefined : eq(linkClicks.workspaceId, workspaceId))
    .groupBy(linkClicks.sourceId);

  const evMap = new Map(eventsPerSource.map((r) => [r.sourceId, r]));
  const dispMap = new Map(dispatchesPerSource.map((r) => [r.sourceId, r.dispatchedCount]));
  const clkMap = new Map(clicksPerSource.map((r) => [r.sourceId, r.clicksCount]));

  const sourceStats: SourceGovernanceStats[] = allSources.map((s) => {
    const ev = evMap.get(s.id);
    const dispatched = dispMap.get(s.id) ?? 0;
    const clicks = clkMap.get(s.id) ?? 0;
    const ctrPercent = dispatched > 0 ? Number(((clicks / dispatched) * 100).toFixed(1)) : 0;

    return {
      sourceId: s.id,
      sourceName: s.name,
      category: s.category,
      enabled: s.enabled,
      weight: s.weight,
      delayMinutes: s.delayMinutes,
      redistributionAllowed: s.redistributionAllowed,
      attributionRequired: s.attributionRequired,
      healthStatus: s.healthStatus,
      rawEventsCount: ev?.rawCount ?? 0,
      confirmedGroupsCount: ev?.confirmedGroups ?? 0,
      alertsDispatchedCount: dispatched,
      linkClicksCount: clicks,
      ctrPercent,
    };
  });

  return { funnel, sourceStats };
}

