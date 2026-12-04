import {
  CORE_QUEUES,
  and,
  canonicalEvents,
  eq,
  inArray,
  sha256Hex,
  sources,
  topics,
  type CoreJobQueue,
  type DbClient,
  type SourceRow,
} from '@sonrisa/db';
import {
  ENV_KEYS,
  SEVERITY_PRIORITY,
  type RuntimeEnv,
} from '@sonrisa/shared';
import { getSourceFeedAdapter } from './adapters/registry.ts';
import type { NormalizedEventJobPayload } from './adapters/types.ts';
import { pollSourceEndpoint } from './http-poller.ts';

export interface IngestionCycleDependencies {
  db: DbClient;
  queue: CoreJobQueue;
  runtimeEnv: RuntimeEnv;
  fetchFn?: typeof fetch;
  nowFn?: () => Date;
}

export interface SourcePollSummary {
  slug: string;
  outcome: 'ok' | 'not_modified' | 'skipped' | 'error';
  parsedCount: number;
  enqueuedCount: number;
  errorMessage?: string;
}

export function isSourceDueForPoll(source: SourceRow, now: Date): boolean {
  if (!source.enabled || source.adapterType === 'synthetic') {
    return false;
  }
  if (source.backoffUntil && source.backoffUntil.getTime() > now.getTime()) {
    return false;
  }
  if (!source.lastPolledAt) {
    return true;
  }
  const nextPollMs = source.lastPolledAt.getTime() + source.pollIntervalSeconds * 1000;
  return now.getTime() >= nextPollMs;
}

function buildNewsdataAuthenticatedUrl(endpointUrl: string, apiKey: string): string {
  const url = new URL(endpointUrl);
  url.searchParams.set('apikey', apiKey);
  return url.toString();
}

function serializeMetricsForComparison(metrics: Record<string, number>): string {
  const sortedEntries = Object.entries(metrics).sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify(sortedEntries);
}

/**
 * Executes a single polite ingestion pass across all due, non-backed-off enabled sources:
 * 1. Fetches raw feed with timeout, User-Agent, and conditional ETag/If-Modified-Since headers
 * 2. Normalizes items via the source's domain adapter
 * 3. Filters out unchanged `(sourceId, externalId)` items while letting metric revisions
 *    (such as updated USGS seismic magnitudes) flow through
 * 4. Publishes new/revised drafts onto `CoreJobQueue` (`event.evaluate`)
 */
export async function runIngestionPollCycle(
  deps: IngestionCycleDependencies,
): Promise<SourcePollSummary[]> {
  const now = deps.nowFn ? deps.nowFn() : new Date();

  const enabledSources = await deps.db
    .select()
    .from(sources)
    .where(eq(sources.enabled, true));

  const dueSources = enabledSources.filter((src) => isSourceDueForPoll(src, now));
  if (dueSources.length === 0) {
    return [];
  }

  const activeTopics = await deps.db
    .select({ slug: topics.slug, keywords: topics.keywords })
    .from(topics)
    .where(eq(topics.enabled, true));

  const summaries: SourcePollSummary[] = [];

  for (const source of dueSources) {
    const adapter = getSourceFeedAdapter(source.adapterType);
    if (!adapter) {
      summaries.push({
        slug: source.slug,
        outcome: 'skipped',
        parsedCount: 0,
        enqueuedCount: 0,
      });
      continue;
    }

    let requestUrlOverride: string | undefined;
    if (source.adapterType === 'newsdata') {
      const newsdataKey = deps.runtimeEnv.getString(ENV_KEYS.NEWSDATA_API_KEY);
      if (!newsdataKey) {
        summaries.push({
          slug: source.slug,
          outcome: 'skipped',
          parsedCount: 0,
          enqueuedCount: 0,
        });
        continue;
      }
      requestUrlOverride = buildNewsdataAuthenticatedUrl(source.endpointUrl, newsdataKey);
    }

    const pollRes = await pollSourceEndpoint(source, {
      runtimeEnv: deps.runtimeEnv,
      fetchFn: deps.fetchFn,
      nowFn: () => now,
      requestUrlOverride,
    });

    if (pollRes.kind === 'not_modified') {
      await deps.db
        .update(sources)
        .set({
          etag: pollRes.etag,
          lastModified: pollRes.lastModified,
          lastPolledAt: now,
          lastSuccessAt: now,
          consecutiveFailures: 0,
          backoffUntil: null,
          healthStatus: 'healthy',
          updatedAt: now,
        })
        .where(eq(sources.id, source.id));

      summaries.push({
        slug: source.slug,
        outcome: 'not_modified',
        parsedCount: 0,
        enqueuedCount: 0,
      });
      continue;
    }

    if (pollRes.kind === 'error') {
      await deps.db
        .update(sources)
        .set({
          lastPolledAt: now,
          consecutiveFailures: pollRes.consecutiveFailures,
          backoffUntil: pollRes.backoffUntil,
          healthStatus: pollRes.healthStatus,
          updatedAt: now,
        })
        .where(eq(sources.id, source.id));

      summaries.push({
        slug: source.slug,
        outcome: 'error',
        parsedCount: 0,
        enqueuedCount: 0,
        errorMessage: pollRes.errorMessage,
      });
      continue;
    }

    // Parse feed payload into normalized drafts
    let parsedDrafts: NormalizedEventJobPayload[] = [];
    try {
      parsedDrafts = adapter.parse({
        source,
        bodyText: pollRes.bodyText,
        topicDictionaries: activeTopics,
      });
    } catch (parseErr) {
      const nextFailures = source.consecutiveFailures + 1;
      const errMsg =
        parseErr instanceof Error ? parseErr.message : 'Feed normalization parse failure';
      await deps.db
        .update(sources)
        .set({
          lastPolledAt: now,
          consecutiveFailures: nextFailures,
          updatedAt: now,
        })
        .where(eq(sources.id, source.id));

      summaries.push({
        slug: source.slug,
        outcome: 'error',
        parsedCount: 0,
        enqueuedCount: 0,
        errorMessage: errMsg,
      });
      continue;
    }

    // Filter out already-ingested unchanged externalIds while preserving metric revisions
    const externalIds = parsedDrafts
      .map((d) => d.externalId)
      .filter((id): id is string => Boolean(id));

    const existingMetricsByExtId = new Map<string, string>();
    if (externalIds.length > 0) {
      const existingRows = await deps.db
        .select({
          externalId: canonicalEvents.externalId,
          metrics: canonicalEvents.metrics,
        })
        .from(canonicalEvents)
        .where(
          and(
            eq(canonicalEvents.sourceId, source.id),
            inArray(canonicalEvents.externalId, externalIds),
          ),
        );

      for (const row of existingRows) {
        if (row.externalId) {
          existingMetricsByExtId.set(
            row.externalId,
            serializeMetricsForComparison(row.metrics),
          );
        }
      }
    }

    let enqueuedCount = 0;
    for (const draft of parsedDrafts) {
      const nextMetricsSig = serializeMetricsForComparison(draft.metrics);
      if (draft.externalId && existingMetricsByExtId.get(draft.externalId) === nextMetricsSig) {
        continue;
      }

      const singletonKey = sha256Hex(
        `${source.id}:${draft.externalId ?? draft.title}:${nextMetricsSig}`,
      );

      await deps.queue.publish<NormalizedEventJobPayload>(
        CORE_QUEUES.EVENT_EVALUATE,
        draft,
        {
          priority: SEVERITY_PRIORITY[draft.severity],
          singletonKey,
        },
      );
      enqueuedCount++;
    }

    await deps.db
      .update(sources)
      .set({
        etag: pollRes.etag,
        lastModified: pollRes.lastModified,
        lastPolledAt: now,
        lastSuccessAt: now,
        consecutiveFailures: 0,
        backoffUntil: null,
        healthStatus: 'healthy',
        updatedAt: now,
      })
      .where(eq(sources.id, source.id));

    summaries.push({
      slug: source.slug,
      outcome: 'ok',
      parsedCount: parsedDrafts.length,
      enqueuedCount,
    });
  }

  return summaries;
}
