import { describe, expect, it } from 'vitest';
import {
  formatMetricsSummary,
  formatThresholdCondition,
  formatUtcTimestamp,
} from './format-telemetry';

describe('format-telemetry helpers', () => {
  it('formats ISO timestamps deterministically in UTC and handles nullish inputs', () => {
    expect(formatUtcTimestamp(null)).toBe('Never');
    expect(formatUtcTimestamp('2026-12-04T19:30:45.000Z')).toBe('2026-12-04 19:30 UTC');
  });

  it('formats numeric metrics maps into concise labels', () => {
    expect(formatMetricsSummary({})).toBe('No numeric metrics');
    expect(formatMetricsSummary({ magnitude: 6.2, pctChange: -5.4 })).toBe(
      'Magnitude: 6.2 · Pct Change: -5.4',
    );
  });

  it('formats flat rule threshold conditions across all operators', () => {
    expect(formatThresholdCondition(null)).toBe('None');
    expect(
      formatThresholdCondition({ metric: 'magnitude', operator: 'gte', value: 5.5 }),
    ).toBe('magnitude ≥ 5.5');
    expect(
      formatThresholdCondition({ metric: 'pctChange', operator: 'abs_gte', value: 5 }),
    ).toBe('|pctChange| ≥ 5');
  });
});
