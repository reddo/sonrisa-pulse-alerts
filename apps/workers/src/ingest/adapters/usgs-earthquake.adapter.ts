import type { Severity } from '@sonrisa/shared';
import { matchCanonicalTopics } from '../../helpers/topic-entity-extractor.ts';
import {
  safeIsoTimestamp,
  type AdapterParseContext,
  type NormalizedEventJobPayload,
  type SourceFeedAdapter,
} from './types.ts';

interface UsgsGeoJsonFeature {
  id?: string;
  properties?: {
    mag?: number | null;
    place?: string | null;
    time?: number | null;
    url?: string | null;
    title?: string | null;
    tsunami?: number | null;
  };
  geometry?: {
    coordinates?: [number, number, number?];
  };
}

function deriveSeismicSeverity(mag: number, fallback: Severity): Severity {
  if (mag >= 7.0) return 'critical';
  if (mag >= 5.5) return 'high';
  return fallback;
}

export const usgsEarthquakeAdapter: SourceFeedAdapter = {
  adapterType: 'usgs_geojson',
  parse({ source, bodyText, topicDictionaries }: AdapterParseContext): NormalizedEventJobPayload[] {
    const parsed = JSON.parse(bodyText) as { features?: UsgsGeoJsonFeature[] };
    const features = Array.isArray(parsed.features) ? parsed.features.slice(0, 30) : [];
    const results: NormalizedEventJobPayload[] = [];

    for (const feature of features) {
      const props = feature.properties;
      if (!props) continue;

      const mag = typeof props.mag === 'number' && Number.isFinite(props.mag) ? props.mag : null;
      const title = props.title?.trim() || (mag !== null ? `M ${mag} Earthquake` : 'Seismic Event');
      const coords = feature.geometry?.coordinates;
      const geo =
        Array.isArray(coords) && typeof coords[0] === 'number' && typeof coords[1] === 'number'
          ? { lon: coords[0], lat: coords[1] }
          : null;

      const seedTopics = ['earthquake', 'seismic'];
      if (props.tsunami === 1) {
        seedTopics.push('tsunami');
      }

      results.push({
        sourceId: source.id,
        externalId: feature.id ? String(feature.id) : undefined,
        sourceUrl: props.url?.trim() || source.endpointUrl,
        title,
        summary: props.place ? `Epicenter location: ${props.place}` : undefined,
        occurredAtIso: safeIsoTimestamp(props.time),
        category: 'natural_disaster',
        topics: matchCanonicalTopics(`${title} ${seedTopics.join(' ')}`, topicDictionaries, seedTopics),
        entities: props.tsunami === 1 ? ['earthquake', 'tsunami'] : ['earthquake'],
        metrics: mag !== null ? { magnitude: Number(mag.toFixed(2)) } : {},
        region: props.place?.trim() || null,
        geo,
        severity: mag !== null ? deriveSeismicSeverity(mag, source.defaultSeverity) : source.defaultSeverity,
        rawPayload: feature as unknown as Record<string, unknown>,
      });
    }

    return results;
  },
};
