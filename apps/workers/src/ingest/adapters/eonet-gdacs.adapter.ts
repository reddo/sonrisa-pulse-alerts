import type { Severity } from '@sonrisa/shared';
import { matchCanonicalTopics } from '../../helpers/topic-entity-extractor.ts';
import {
  parseXmlDocument,
  safeIsoTimestamp,
  stripHtmlTags,
  toArray,
  type AdapterParseContext,
  type NormalizedEventJobPayload,
  type SourceFeedAdapter,
} from './types.ts';

/**
 * NASA EONET v3 JSON Natural Event Tracker Adapter
 */
export const nasaEonetAdapter: SourceFeedAdapter = {
  adapterType: 'nasa_eonet',
  parse({ source, bodyText, topicDictionaries }: AdapterParseContext): NormalizedEventJobPayload[] {
    const parsed = JSON.parse(bodyText) as {
      events?: Array<{
        id?: string;
        title?: string;
        link?: string;
        categories?: Array<{ id?: string; title?: string }>;
        sources?: Array<{ id?: string; url?: string }>;
        geometry?: Array<{
          date?: string;
          coordinates?: [number, number];
          magnitudeValue?: number | null;
        }>;
      }>;
    };

    const events = Array.isArray(parsed.events) ? parsed.events.slice(0, 25) : [];
    const results: NormalizedEventJobPayload[] = [];

    for (const ev of events) {
      if (!ev.title) continue;
      const latestGeo = ev.geometry && ev.geometry.length > 0 ? ev.geometry[ev.geometry.length - 1] : undefined;
      const coords = latestGeo?.coordinates;
      const geo =
        Array.isArray(coords) && typeof coords[0] === 'number' && typeof coords[1] === 'number'
          ? { lon: coords[0], lat: coords[1] }
          : null;

      const catTitle = ev.categories?.[0]?.title?.toLowerCase() ?? 'hazard';
      const metrics: Record<string, number> = {};
      if (typeof latestGeo?.magnitudeValue === 'number' && Number.isFinite(latestGeo.magnitudeValue)) {
        metrics.magnitude = latestGeo.magnitudeValue;
      }

      results.push({
        sourceId: source.id,
        externalId: ev.id,
        sourceUrl: ev.sources?.[0]?.url || ev.link || source.endpointUrl,
        title: ev.title.trim(),
        occurredAtIso: safeIsoTimestamp(latestGeo?.date),
        category: 'natural_disaster',
        topics: matchCanonicalTopics(`${ev.title} ${catTitle}`, topicDictionaries, [catTitle]),
        entities: [catTitle],
        metrics,
        region: null,
        geo,
        severity: source.defaultSeverity,
        rawPayload: ev as unknown as Record<string, unknown>,
      });
    }

    return results;
  },
};

function mapGdacsAlertLevel(level: string | undefined, fallback: Severity): Severity {
  const normalized = level?.trim().toLowerCase();
  if (normalized === 'red') return 'critical';
  if (normalized === 'orange') return 'high';
  return fallback;
}

const GDACS_EVENT_CODE_MAP: Record<string, string> = {
  eq: 'earthquake',
  tc: 'cyclone',
  fl: 'flood',
  vo: 'volcano',
  wf: 'wildfire',
  dr: 'drought',
};

/**
 * GDACS Global Disaster Alert & Coordination System RSS/GeoRSS Adapter
 */
export const gdacsAdapter: SourceFeedAdapter = {
  adapterType: 'gdacs',
  parse({ source, bodyText, topicDictionaries }: AdapterParseContext): NormalizedEventJobPayload[] {
    const doc = parseXmlDocument(bodyText);
    const rss = doc.rss as { channel?: { item?: unknown } } | undefined;
    const items = toArray(rss?.channel?.item).slice(0, 25) as Array<Record<string, unknown>>;
    const results: NormalizedEventJobPayload[] = [];

    for (const item of items) {
      const title = typeof item.title === 'string' ? item.title.trim() : '';
      if (!title) continue;

      const link = typeof item.link === 'string' ? item.link.trim() : source.endpointUrl;
      const guidRaw = item.guid;
      const externalId =
        typeof guidRaw === 'string'
          ? guidRaw
          : typeof (guidRaw as Record<string, unknown> | undefined)?.['#text'] === 'string'
            ? String((guidRaw as Record<string, unknown>)['#text'])
            : link;

      const alertLevel = typeof item['gdacs:alertlevel'] === 'string' ? item['gdacs:alertlevel'] : undefined;
      const eventCode = typeof item['gdacs:eventtype'] === 'string' ? item['gdacs:eventtype'].toLowerCase() : '';
      const hazardEntity = GDACS_EVENT_CODE_MAP[eventCode] ?? 'disaster';
      const country = typeof item['gdacs:country'] === 'string' ? item['gdacs:country'].trim() : null;

      let geo: { lat: number; lon: number } | null = null;
      const pointStr = typeof item['georss:point'] === 'string' ? item['georss:point'].trim() : '';
      if (pointStr) {
        const parts = pointStr.split(/\s+/).map(Number);
        if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
          geo = { lat: parts[0]!, lon: parts[1]! };
        }
      }

      const metrics: Record<string, number> = {};
      const sevObj = item['gdacs:severity'] as Record<string, unknown> | undefined;
      const sevVal = Number(sevObj?.['@_value']);
      if (Number.isFinite(sevVal)) {
        metrics.magnitude = sevVal;
      }

      results.push({
        sourceId: source.id,
        externalId,
        sourceUrl: link,
        title,
        summary: stripHtmlTags(typeof item.description === 'string' ? item.description : undefined),
        occurredAtIso: safeIsoTimestamp(typeof item.pubDate === 'string' ? item.pubDate : undefined),
        category: 'natural_disaster',
        topics: matchCanonicalTopics(title, topicDictionaries, [hazardEntity]),
        entities: [hazardEntity],
        metrics,
        region: country || null,
        geo,
        severity: mapGdacsAlertLevel(alertLevel, source.defaultSeverity),
        rawPayload: item,
      });
    }

    return results;
  },
};
