import type { SourceHealthStatus } from '@sonrisa/shared';

export const BACKOFF_DEFAULTS = {
  BASE_DELAY_MS: 15_000,
  MAX_DELAY_MS: 30 * 60 * 1000, // 30 minutes cap
  DEGRADED_FAILURE_THRESHOLD: 3,
  QUARANTINED_FAILURE_THRESHOLD: 10,
} as const;

/**
 * Parses an HTTP `Retry-After` header (either integer seconds or HTTP-date) into milliseconds.
 */
export function parseRetryAfterMs(
  retryAfterHeader: string | null | undefined,
  nowMs = Date.now(),
): number | null {
  if (!retryAfterHeader) {
    return null;
  }
  const trimmed = retryAfterHeader.trim();
  if (!trimmed) {
    return null;
  }

  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(Math.round(seconds * 1000), BACKOFF_DEFAULTS.MAX_DELAY_MS);
  }

  const parsedDateMs = Date.parse(trimmed);
  if (!Number.isNaN(parsedDateMs)) {
    const delta = parsedDateMs - nowMs;
    return delta > 0 ? Math.min(delta, BACKOFF_DEFAULTS.MAX_DELAY_MS) : 0;
  }

  return null;
}

/**
 * Computes exponential backoff with jitter (`0.5x .. 1.0x` equal jitter) for `429` / `5xx`
 * or transient network errors, honoring `Retry-After` when larger than the jittered delay.
 */
export function computePoliteBackoffMs(options: {
  consecutiveFailures: number;
  retryAfterHeader?: string | null;
  randomFn?: () => number;
  nowMs?: number;
}): number {
  const attempt = Math.max(1, options.consecutiveFailures);
  const random = options.randomFn ?? Math.random;
  const rawExp = Math.min(
    BACKOFF_DEFAULTS.MAX_DELAY_MS,
    BACKOFF_DEFAULTS.BASE_DELAY_MS * Math.pow(2, attempt - 1),
  );
  // Equal jitter in [0.5 * rawExp, 1.0 * rawExp] prevents thundering-herd retries
  const jitteredMs = Math.round(rawExp * (0.5 + 0.5 * random()));

  const retryAfterMs = parseRetryAfterMs(options.retryAfterHeader, options.nowMs);
  if (retryAfterMs !== null) {
    return Math.max(retryAfterMs, jitteredMs);
  }

  return jitteredMs;
}

/**
 * Classifies operational health of a source based on consecutive poll failures:
 * - `0..2`:  `healthy`
 * - `3..9`:  `degraded`
 * - `10+`:   `quarantined` (auto-degrade/quarantine hint surfaced to Ops Admins)
 */
export function deriveSourceHealthStatus(consecutiveFailures: number): SourceHealthStatus {
  if (consecutiveFailures >= BACKOFF_DEFAULTS.QUARANTINED_FAILURE_THRESHOLD) {
    return 'quarantined';
  }
  if (consecutiveFailures >= BACKOFF_DEFAULTS.DEGRADED_FAILURE_THRESHOLD) {
    return 'degraded';
  }
  return 'healthy';
}
