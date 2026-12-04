import type { RuleThreshold } from '@sonrisa/shared';
import { formatIdentifierLabel } from './format-label';

/**
 * Formats an ISO-8601 timestamp into a concise, deterministic UTC display string (`YYYY-MM-DD HH:mm UTC`).
 */
export function formatUtcTimestamp(isoValue: string | null | undefined): string {
  if (!isoValue) {
    return 'Never';
  }
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) {
    return 'Invalid date';
  }
  const iso = date.toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

/**
 * Formats a canonical event's numeric `metrics` record into a concise human-readable summary.
 */
export function formatMetricsSummary(metrics: Record<string, number> | null | undefined): string {
  if (!metrics) {
    return 'No numeric metrics';
  }
  const entries = Object.entries(metrics);
  if (entries.length === 0) {
    return 'No numeric metrics';
  }
  return entries
    .map(([key, value]) => `${formatIdentifierLabel(key)}: ${value}`)
    .join(' · ');
}

/**
 * Formats a flat v1 `RuleThreshold` condition (`gte`, `lte`, `abs_gte`, `eq`) for UI display.
 */
export function formatThresholdCondition(threshold: RuleThreshold | null | undefined): string {
  if (!threshold) {
    return 'None';
  }
  switch (threshold.operator) {
    case 'gte':
      return `${threshold.metric} ≥ ${threshold.value}`;
    case 'lte':
      return `${threshold.metric} ≤ ${threshold.value}`;
    case 'abs_gte':
      return `|${threshold.metric}| ≥ ${threshold.value}`;
    case 'eq':
      return `${threshold.metric} = ${threshold.value}`;
  }
}
