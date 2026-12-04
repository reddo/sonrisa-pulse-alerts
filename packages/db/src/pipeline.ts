import crypto from 'node:crypto';
import { and, desc, eq, gt, inArray } from 'drizzle-orm';
import {
  SEVERITY_DEFAULT_LATENCY_SECONDS,
  SEVERITY_PRIORITY,
  evaluateConfirmationPolicy,
  matchesFlatAlertRule,
  type AlertSourceLink,
  type EventCategory,
  type GeoCoordinates,
  type RichAlertPayload,
  type Severity,
} from '@sonrisa/shared';
import type { DbClient } from './client.ts';
import { generateClickToken } from './helpers/crypto.ts';
import { computeDedupFingerprint, getDedupWindowMs } from './helpers/fingerprint.ts';
import {
  alertDispatches,
  alertRuleDestinations,
  alertRules,
  canonicalEvents,
  channelDestinations,
  dedupGroups,
  sources,
  trackedLinks,
  workspaceSourceConfigs,
  type AlertDispatchRow,
  type CanonicalEventRow,
  type ChannelDestinationRow,
  type DedupGroupRow,
} from './schema.ts';

export interface IngestEventDraft {
  sourceId: string;
  externalId?: string;
  sourceUrl: string;
  title: string;
  summary?: string;
  occurredAt?: Date;
  category?: EventCategory;
  topics?: string[];
  entities?: string[];
  metrics?: Record<string, number>;
  region?: string | null;
  geo?: GeoCoordinates | null;
  severity?: Severity;
  rawPayload?: Record<string, unknown>;
  fingerprintOverride?: string;
}

export interface PipelineEvaluationOutcome {
  canonicalEvent: CanonicalEventRow;
  dedupGroup: DedupGroupRow;
  newlyConfirmed: boolean;
  dispatchesCreated: AlertDispatchRow[];
}

function pickHigherSeverity(a: Severity, b: Severity): Severity {
  return SEVERITY_PRIORITY[a] >= SEVERITY_PRIORITY[b] ? a : b;
}

/**
 * Core ingestion -> rolling-window deduplication -> weighted confirmation -> flat rule matching
 * pipeline service. Wrapped in a PostgreSQL transaction so multi-table writes (`dedup_groups`,
 * `canonical_events`, `tracked_links`, `alert_dispatches`) succeed or roll back atomically.
 * Decoupled completely from downstream Email/Slack SDKs.
 */
export async function ingestAndEvaluateEvent(
  db: DbClient,
  draft: IngestEventDraft,
  options: { apiBaseUrl: string },
): Promise<PipelineEvaluationOutcome> {
  return db.transaction(async (tx) => {
    const [source] = await tx
      .select()
      .from(sources)
      .where(eq(sources.id, draft.sourceId))
      .limit(1);
    if (!source) {
      throw new Error(`Source not found: ${draft.sourceId}`);
    }

    const now = new Date();
    const occurredAt = draft.occurredAt ?? now;
    const category = draft.category ?? source.category;
    const eventSeverity = draft.severity ?? source.defaultSeverity;
    const topicsList = draft.topics ?? [];
    const entitiesList = draft.entities ?? [];
    const metricsMap = draft.metrics ?? {};
    const regionVal = draft.region ?? null;
    const geoVal = draft.geo ?? null;

    const fingerprint = computeDedupFingerprint({
      category,
      title: draft.title,
      entities: entitiesList,
      topics: topicsList,
      region: regionVal,
      geo: geoVal,
      metrics: metricsMap,
      fingerprintOverride: draft.fingerprintOverride,
    });

    // 1. Locate active rolling-window dedup group or create a new one
    const [existingGroup] = await tx
      .select()
      .from(dedupGroups)
      .where(and(eq(dedupGroups.fingerprint, fingerprint), gt(dedupGroups.windowExpiresAt, now)))
      .orderBy(desc(dedupGroups.updatedAt))
      .limit(1);

    const mergedSeverity = existingGroup
      ? pickHigherSeverity(existingGroup.severity, eventSeverity)
      : eventSeverity;

    const updatedSourceWeights: Record<string, number> = {
      ...(existingGroup?.sourceWeights ?? {}),
      [source.id]: source.weight, // Idempotent per distinct sourceId!
    };

    const confirmation = evaluateConfirmationPolicy({
      severity: mergedSeverity,
      sourceWeights: updatedSourceWeights,
    });

    // Once confirmed, a group stays confirmed even if subsequent updates arrive
    const finalConfirmationState =
      existingGroup?.confirmationState === 'confirmed'
        ? 'confirmed'
        : confirmation.confirmationState;

    const newlyConfirmed =
      existingGroup?.confirmationState !== 'confirmed' && finalConfirmationState === 'confirmed';

    const mergedMetrics: Record<string, number> = {
      ...(existingGroup?.latestMetrics ?? {}),
      ...metricsMap,
    };

    let groupRow: DedupGroupRow;
    if (existingGroup) {
      const [updated] = await tx
        .update(dedupGroups)
        .set({
          canonicalTitle: draft.title,
          severity: mergedSeverity,
          confirmationState: finalConfirmationState,
          distinctSourceCount: confirmation.distinctSourceCount,
          combinedWeight: confirmation.combinedWeight,
          sourceWeights: updatedSourceWeights,
          latestMetrics: mergedMetrics,
          region: regionVal ?? existingGroup.region,
          confirmedAt:
            existingGroup.confirmedAt ?? (finalConfirmationState === 'confirmed' ? now : null),
          updatedAt: now,
        })
        .where(eq(dedupGroups.id, existingGroup.id))
        .returning();
      groupRow = updated!;
    } else {
      const windowExpiresAt = new Date(now.getTime() + getDedupWindowMs(category));
      const [inserted] = await tx
        .insert(dedupGroups)
        .values({
          fingerprint,
          category,
          canonicalTitle: draft.title,
          severity: mergedSeverity,
          confirmationState: finalConfirmationState,
          distinctSourceCount: confirmation.distinctSourceCount,
          combinedWeight: confirmation.combinedWeight,
          sourceWeights: updatedSourceWeights,
          latestMetrics: mergedMetrics,
          region: regionVal,
          firstSeenAt: now,
          windowExpiresAt,
          confirmedAt: finalConfirmationState === 'confirmed' ? now : null,
          updatedAt: now,
        })
        .returning();
      groupRow = inserted!;
    }

    // 2. Insert canonical event record
    const [insertedEvent] = await tx
      .insert(canonicalEvents)
      .values({
        dedupGroupId: groupRow.id,
        sourceId: source.id,
        externalId: draft.externalId ?? null,
        sourceName: source.name,
        sourceUrl: draft.sourceUrl,
        title: draft.title,
        summary: draft.summary ?? null,
        occurredAt,
        ingestedAt: now,
        category,
        topics: topicsList,
        entities: entitiesList,
        metrics: mergedMetrics,
        region: groupRow.region,
        geo: geoVal,
        severity: groupRow.severity,
        sourceWeight: source.weight,
        confirmationState: finalConfirmationState,
        rawPayload: draft.rawPayload ?? {},
      })
      .returning();
    const eventRow = insertedEvent!;

    if (newlyConfirmed && existingGroup) {
      await tx
        .update(canonicalEvents)
        .set({ confirmationState: 'confirmed' })
        .where(eq(canonicalEvents.dedupGroupId, groupRow.id));
    }

    // 3. Only evaluate user alert rules when the dedup group is `confirmed`
    if (finalConfirmationState !== 'confirmed') {
      return {
        canonicalEvent: eventRow,
        dedupGroup: groupRow,
        newlyConfirmed: false,
        dispatchesCreated: [],
      };
    }

    // Fetch all events & sources in this dedup group to build aggregated signals + source attribution
    const groupEvents = await tx
      .select()
      .from(canonicalEvents)
      .where(eq(canonicalEvents.dedupGroupId, groupRow.id));

    const contributingSourceIds = Array.from(new Set(groupEvents.map((e) => e.sourceId)));
    const contributingSources = await tx
      .select()
      .from(sources)
      .where(inArray(sources.id, contributingSourceIds));
    const sourceById = new Map(contributingSources.map((s) => [s.id, s]));

    // Aggregate topics & entities across corroborating reports in the group
    const aggregatedTopics = Array.from(new Set(groupEvents.flatMap((e) => e.topics)));
    const aggregatedEntities = Array.from(new Set(groupEvents.flatMap((e) => e.entities)));

    // Load workspace source overrides so disabled workspace sources do not fire rules
    const wsOverrides = await tx
      .select()
      .from(workspaceSourceConfigs)
      .where(inArray(workspaceSourceConfigs.sourceId, contributingSourceIds));

    const wsSourceEnabledMap = new Map<string, boolean>();
    for (const cfg of wsOverrides) {
      wsSourceEnabledMap.set(`${cfg.workspaceId}:${cfg.sourceId}`, cfg.enabled);
    }

    // Load all active rules
    const activeRules = await tx.select().from(alertRules).where(eq(alertRules.enabled, true));
    if (activeRules.length === 0) {
      return {
        canonicalEvent: eventRow,
        dedupGroup: groupRow,
        newlyConfirmed,
        dispatchesCreated: [],
      };
    }

    const ruleIds = activeRules.map((r) => r.id);
    const ruleDestLinks = await tx
      .select()
      .from(alertRuleDestinations)
      .where(inArray(alertRuleDestinations.ruleId, ruleIds));

    const destIds = Array.from(new Set(ruleDestLinks.map((l) => l.destinationId)));
    const activeDestinations =
      destIds.length > 0
        ? await tx
            .select()
            .from(channelDestinations)
            .where(
              and(inArray(channelDestinations.id, destIds), eq(channelDestinations.enabled, true)),
            )
        : [];
    const destById = new Map(activeDestinations.map((d) => [d.id, d]));

    const destsByRuleId = new Map<string, ChannelDestinationRow[]>();
    for (const link of ruleDestLinks) {
      const dest = destById.get(link.destinationId);
      if (dest) {
        const list = destsByRuleId.get(link.ruleId) ?? [];
        list.push(dest);
        destsByRuleId.set(link.ruleId, list);
      }
    }

    const dispatchesCreated: AlertDispatchRow[] = [];
    const trimmedApiBase = options.apiBaseUrl.replace(/\/$/, '');

    // Deduplicate source events per sourceId (picking latest URL/event per source)
    const latestEventBySource = new Map<string, CanonicalEventRow>();
    for (const ge of groupEvents) {
      latestEventBySource.set(ge.sourceId, ge);
    }

    for (const rule of activeRules) {
      const hasEnabledWorkspaceSource = contributingSourceIds.some((srcId) => {
        const src = sourceById.get(srcId);
        if (!src || !src.enabled) return false;
        const explicitWsSetting = wsSourceEnabledMap.get(`${rule.workspaceId}:${srcId}`);
        return explicitWsSetting ?? true;
      });

      if (!hasEnabledWorkspaceSource) {
        continue;
      }

      const isMatch = matchesFlatAlertRule(
        {
          enabled: rule.enabled,
          category: rule.category ?? null,
          keywordOrTopic: rule.keywordOrTopic ?? null,
          entity: rule.entity ?? null,
          region: rule.region ?? null,
          threshold: rule.threshold ?? null,
        },
        {
          category: groupRow.category,
          title: groupRow.canonicalTitle,
          summary: eventRow.summary ?? undefined,
          topics: aggregatedTopics,
          entities: aggregatedEntities,
          region: groupRow.region,
          metrics: groupRow.latestMetrics,
        },
      );

      if (!isMatch) {
        continue;
      }

      const ruleDests = destsByRuleId.get(rule.id) ?? [];
      for (const dest of ruleDests) {
        if (dest.workspaceId !== rule.workspaceId) {
          continue;
        }

        // Check idempotency before minting tracked links
        const existingDispatch = await tx
          .select({ id: alertDispatches.id })
          .from(alertDispatches)
          .where(
            and(
              eq(alertDispatches.ruleId, rule.id),
              eq(alertDispatches.dedupGroupId, groupRow.id),
              eq(alertDispatches.destinationId, dest.id),
            ),
          )
          .limit(1);

        if (existingDispatch.length > 0) {
          continue;
        }

        const dispatchId = crypto.randomUUID();
        const sourceLinks: AlertSourceLink[] = [];
        const attributionLines: string[] = [];
        let maxDelayMinutes = 0;

        for (const [srcId, srcEvent] of latestEventBySource.entries()) {
          const srcMeta = sourceById.get(srcId);
          if (!srcMeta) continue;

          const clickToken = generateClickToken();
          await tx.insert(trackedLinks).values({
            clickToken,
            targetUrl: srcEvent.sourceUrl,
            alertId: dispatchId,
            eventId: srcEvent.id,
            sourceId: srcMeta.id,
            ruleId: rule.id,
            workspaceId: rule.workspaceId,
            channel: dest.channelType,
          });

          sourceLinks.push({
            sourceId: srcMeta.id,
            sourceName: srcMeta.name,
            trackedUrl: `${trimmedApiBase}/api/v1/alerts/clicks/${clickToken}`,
            canonicalUrl: srcEvent.sourceUrl,
            attributionRequired: srcMeta.attributionRequired,
            attributionText: srcMeta.attributionText,
            delayMinutes: srcMeta.delayMinutes,
          });

          if (srcMeta.attributionRequired) {
            attributionLines.push(srcMeta.attributionText ?? `Source: ${srcMeta.name}`);
          }
          if (srcMeta.delayMinutes > maxDelayMinutes) {
            maxDelayMinutes = srcMeta.delayMinutes;
          }
        }

        const latencySeconds =
          rule.latencyOverrideSeconds ?? SEVERITY_DEFAULT_LATENCY_SECONDS[groupRow.severity];
        const scheduledFor = new Date(now.getTime() + latencySeconds * 1000);

        const richPayload: RichAlertPayload = {
          alertId: dispatchId,
          dedupGroupId: groupRow.id,
          eventId: eventRow.id,
          ruleId: rule.id,
          ruleName: rule.name,
          workspaceId: rule.workspaceId,
          headline: groupRow.canonicalTitle,
          summary: eventRow.summary ?? null,
          category: groupRow.category,
          severity: groupRow.severity,
          confirmationState: 'confirmed',
          distinctSourceCount: groupRow.distinctSourceCount,
          combinedWeight: groupRow.combinedWeight,
          topics: aggregatedTopics,
          entities: aggregatedEntities,
          metrics: groupRow.latestMetrics,
          region: groupRow.region,
          occurredAt: eventRow.occurredAt.toISOString(),
          dispatchedAt: now.toISOString(),
          sources: sourceLinks,
          attributionLines: Array.from(new Set(attributionLines)),
          maxDelayMinutes,
        };

        const insertedDispatches = await tx
          .insert(alertDispatches)
          .values({
            id: dispatchId,
            workspaceId: rule.workspaceId,
            ruleId: rule.id,
            dedupGroupId: groupRow.id,
            eventId: eventRow.id,
            destinationId: dest.id,
            channelType: dest.channelType,
            severity: groupRow.severity,
            severityPriority: SEVERITY_PRIORITY[groupRow.severity],
            status: 'queued',
            scheduledFor,
            payloadSnapshot: richPayload,
          })
          .onConflictDoNothing()
          .returning();

        if (insertedDispatches[0]) {
          dispatchesCreated.push(insertedDispatches[0]);
        }
      }
    }

    return {
      canonicalEvent: eventRow,
      dedupGroup: groupRow,
      newlyConfirmed,
      dispatchesCreated,
    };
  });
}
