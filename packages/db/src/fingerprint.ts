import type { EventCategory, GeoCoordinates } from '@sonrisa/shared';
import { sha256Hex } from './crypto.js';

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'over',
  'after', 'near', 'amid', 'says', 'report', 'reports', 'update', 'breaking',
  'news', 'alert', 'live', 'new', 'has', 'have', 'are', 'was', 'were',
]);

export function getDedupWindowMs(category: EventCategory): number {
  switch (category) {
    case 'market_movement':
      return 60 * 60 * 1000; // 1 hour rolling window
    case 'natural_disaster':
    case 'breaking_news':
      return 6 * 60 * 60 * 1000; // 6 hour rolling window
  }
}

export interface FingerprintInput {
  category: EventCategory;
  title: string;
  entities: string[];
  topics: string[];
  region: string | null;
  geo: GeoCoordinates | null;
  metrics: Record<string, number>;
  fingerprintOverride?: string;
}

function normalizeToken(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function extractHeadlineSignature(title: string): string {
  const tokens = title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOPWORDS.has(w));
  const uniqueSorted = Array.from(new Set(tokens)).sort().slice(0, 5);
  return uniqueSorted.join('|') || normalizeToken(title).slice(0, 32);
}

/**
 * Generates a category-aware deduplication fingerprint so near-identical multi-source
 * reports or revised agency measurements (e.g., USGS M5.9 -> M6.1) cluster under one dedupGroupId.
 */
export function computeDedupFingerprint(input: FingerprintInput): string {
  if (input.fingerprintOverride && input.fingerprintOverride.trim().length > 0) {
    return `${input.category}:custom:${normalizeToken(input.fingerprintOverride)}`;
  }

  const sortedEntities = input.entities
    .map(normalizeToken)
    .filter(Boolean)
    .sort()
    .slice(0, 3);

  switch (input.category) {
    case 'natural_disaster': {
      const hazard = sortedEntities[0] ?? input.topics.map(normalizeToken)[0] ?? 'hazard';
      if (input.geo) {
        // ~0.5 degree (~55km) spatial grid bucket groups revised epicenters & cross-agency alerts
        const latBucket = (Math.round(input.geo.lat * 2) / 2).toFixed(1);
        const lonBucket = (Math.round(input.geo.lon * 2) / 2).toFixed(1);
        return `natural_disaster:${hazard}:geo:${latBucket},${lonBucket}`;
      }
      const regionKey = input.region ? normalizeToken(input.region) : extractHeadlineSignature(input.title);
      return `natural_disaster:${hazard}:reg:${regionKey}`;
    }

    case 'market_movement': {
      const primaryEntity = sortedEntities[0] ?? 'market';
      const pctChange = input.metrics.pctChange;
      const direction =
        typeof pctChange === 'number'
          ? pctChange >= 0
            ? 'up'
            : 'down'
          : input.topics.map(normalizeToken)[0] ?? 'event';
      return `market_movement:${primaryEntity}:${direction}`;
    }

    case 'breaking_news': {
      const entityKey = sortedEntities.join(',') || 'general';
      const sig = extractHeadlineSignature(input.title);
      return `breaking_news:${sha256Hex(`${entityKey}::${sig}`).slice(0, 24)}`;
    }
  }
}
