import { XMLParser } from 'fast-xml-parser';
import type { IngestEventDraft, SourceRow } from '@sonrisa/db';
import type {
  EventCategory,
  GeoCoordinates,
  Severity,
  SourceAdapterType,
} from '@sonrisa/shared';
import type { TopicKeywordEntry } from '../../helpers/topic-entity-extractor.ts';

/**
 * JSON-serializable event draft published from the `ingest` worker onto the
 * `pg-boss` `event.evaluate` queue and consumed by the `evaluation` worker.
 */
export interface NormalizedEventJobPayload {
  sourceId: string;
  externalId?: string;
  sourceUrl: string;
  title: string;
  summary?: string;
  occurredAtIso: string;
  category: EventCategory;
  topics: string[];
  entities: string[];
  metrics: Record<string, number>;
  region: string | null;
  geo: GeoCoordinates | null;
  severity: Severity;
  rawPayload: Record<string, unknown>;
}

export function toIngestEventDraft(payload: NormalizedEventJobPayload): IngestEventDraft {
  return {
    sourceId: payload.sourceId,
    externalId: payload.externalId,
    sourceUrl: payload.sourceUrl,
    title: payload.title,
    summary: payload.summary,
    occurredAt: new Date(payload.occurredAtIso),
    category: payload.category,
    topics: payload.topics,
    entities: payload.entities,
    metrics: payload.metrics,
    region: payload.region,
    geo: payload.geo,
    severity: payload.severity,
    rawPayload: payload.rawPayload,
  };
}

export interface AdapterParseContext {
  source: Pick<
    SourceRow,
    'id' | 'slug' | 'name' | 'category' | 'defaultSeverity' | 'endpointUrl' | 'adapterConfig'
  >;
  bodyText: string;
  topicDictionaries: TopicKeywordEntry[];
}

export interface SourceFeedAdapter {
  readonly adapterType: SourceAdapterType;
  parse(context: AdapterParseContext): NormalizedEventJobPayload[];
}

const sharedXmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true,
});

export function parseXmlDocument(xmlText: string): Record<string, unknown> {
  return (sharedXmlParser.parse(xmlText) as Record<string, unknown>) ?? {};
}

export function toArray<T>(val: T | T[] | undefined | null): T[] {
  if (val === undefined || val === null) return [];
  return Array.isArray(val) ? val : [val];
}

export function safeIsoTimestamp(raw: string | number | undefined | null): string {
  if (raw === undefined || raw === null || raw === '') {
    return new Date().toISOString();
  }
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
}

export function stripHtmlTags(raw: string | undefined | null): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length > 0 ? cleaned.slice(0, 1000) : undefined;
}
