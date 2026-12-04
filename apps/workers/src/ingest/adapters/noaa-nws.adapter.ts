import type { GeoCoordinates, Severity } from '@sonrisa/shared';
import { matchCanonicalTopics } from '../../helpers/topic-entity-extractor.ts';
import {
  safeIsoTimestamp,
  stripHtmlTags,
  type AdapterParseContext,
  type NormalizedEventJobPayload,
  type SourceFeedAdapter,
} from './types.ts';

interface NoaaAlertFeature {
  id?: string;
  properties?: {
    id?: string;
    event?: string;
    headline?: string | null;
    description?: string | null;
    areaDesc?: string | null;
    severity?: string | null;
    sent?: string | null;
    effective?: string | null;
    '@id'?: string | null;
  };
  geometry?: {
    type?: string;
    coordinates?: unknown;
  } | null;
}

function mapNoaaSeverity(raw: string | null | undefined, fallback: Severity): Severity {
  const normalized = raw?.toLowerCase();
  if (normalized === 'extreme') return 'critical';
  if (normalized === 'severe') return 'high';
  return fallback;
}

function extractFirstCoordinate(geometry: NoaaAlertFeature['geometry']): GeoCoordinates | null {
  if (!geometry || !Array.isArray(geometry.coordinates)) return null;
  if (
    geometry.type === 'Point' &&
    typeof geometry.coordinates[0] === 'number' &&
    typeof geometry.coordinates[1] === 'number'
  ) {
    return { lon: geometry.coordinates[0], lat: geometry.coordinates[1] };
  }
  const ring = geometry.coordinates[0];
  const firstPair = Array.isArray(ring) ? ring[0] : null;
  if (
    Array.isArray(firstPair) &&
    typeof firstPair[0] === 'number' &&
    typeof firstPair[1] === 'number'
  ) {
    return { lon: firstPair[0], lat: firstPair[1] };
  }
  return null;
}

export const noaaNwsAdapter: SourceFeedAdapter = {
  adapterType: 'noaa_nws',
  parse({ source, bodyText, topicDictionaries }: AdapterParseContext): NormalizedEventJobPayload[] {
    const parsed = JSON.parse(bodyText) as { features?: NoaaAlertFeature[] };
    const features = Array.isArray(parsed.features) ? parsed.features.slice(0, 25) : [];
    const results: NormalizedEventJobPayload[] = [];

    for (const feature of features) {
      const props = feature.properties;
      if (!props) continue;

      const hazardEvent = props.event?.trim() || 'Weather Alert';
      const title = props.headline?.trim() || `${hazardEvent}${props.areaDesc ? ` — ${props.areaDesc}` : ''}`;
      const hazardToken = hazardEvent.toLowerCase().split(/\s+/)[0] ?? 'weather';

      results.push({
        sourceId: source.id,
        externalId: props.id ?? feature.id,
        sourceUrl: props['@id']?.trim() || 'https://www.weather.gov/alerts',
        title,
        summary: stripHtmlTags(props.description),
        occurredAtIso: safeIsoTimestamp(props.effective ?? props.sent),
        category: 'natural_disaster',
        topics: matchCanonicalTopics(`${title} ${hazardEvent}`, topicDictionaries, [hazardToken]),
        entities: [hazardToken],
        metrics: {},
        region: props.areaDesc?.trim() || null,
        geo: extractFirstCoordinate(feature.geometry),
        severity: mapNoaaSeverity(props.severity, source.defaultSeverity),
        rawPayload: feature as unknown as Record<string, unknown>,
      });
    }

    return results;
  },
};
