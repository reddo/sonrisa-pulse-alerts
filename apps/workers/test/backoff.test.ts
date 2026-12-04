import { describe, expect, it } from 'vitest';
import {
  computePoliteBackoffMs,
  deriveSourceHealthStatus,
  parseRetryAfterMs,
} from '../src/helpers/backoff.ts';

describe('@sonrisa/workers polite backoff & source health helpers', () => {
  it('parses Retry-After seconds and HTTP dates with max cap', () => {
    expect(parseRetryAfterMs('45')).toBe(45_000);
    const baseNow = Date.parse('2026-12-04T12:00:00Z');
    expect(parseRetryAfterMs('Fri, 04 Dec 2026 12:02:00 GMT', baseNow)).toBe(120_000);
    expect(parseRetryAfterMs(null)).toBeNull();
  });

  it('computes exponential backoff with jitter and honors Retry-After floor', () => {
    const attempt1 = computePoliteBackoffMs({
      consecutiveFailures: 1,
      randomFn: () => 1, // max end of jitter -> 15_000ms
    });
    expect(attempt1).toBe(15_000);

    const attempt3 = computePoliteBackoffMs({
      consecutiveFailures: 3,
      randomFn: () => 0, // min end of equal jitter -> 0.5 * 60_000 = 30_000ms
    });
    expect(attempt3).toBe(30_000);

    const withRetryAfter = computePoliteBackoffMs({
      consecutiveFailures: 1,
      retryAfterHeader: '90',
      randomFn: () => 0.5,
    });
    expect(withRetryAfter).toBe(90_000);
  });

  it('transitions source health status from healthy -> degraded -> quarantined', () => {
    expect(deriveSourceHealthStatus(0)).toBe('healthy');
    expect(deriveSourceHealthStatus(2)).toBe('healthy');
    expect(deriveSourceHealthStatus(3)).toBe('degraded');
    expect(deriveSourceHealthStatus(9)).toBe('degraded');
    expect(deriveSourceHealthStatus(10)).toBe('quarantined');
  });
});
