import { ENV_KEYS, RuntimeEnv, type SourceHealthStatus } from '@sonrisa/shared';
import {
  computePoliteBackoffMs,
  deriveSourceHealthStatus,
} from '../helpers/backoff.ts';

export interface PollableSourceTarget {
  id: string;
  slug: string;
  endpointUrl: string;
  etag: string | null;
  lastModified: string | null;
  consecutiveFailures: number;
}

export type HttpPollResult =
  | {
      kind: 'ok';
      statusCode: number;
      bodyText: string;
      contentType: string | null;
      etag: string | null;
      lastModified: string | null;
    }
  | {
      kind: 'not_modified';
      statusCode: 304;
      etag: string | null;
      lastModified: string | null;
    }
  | {
      kind: 'error';
      statusCode: number | null;
      errorMessage: string;
      consecutiveFailures: number;
      backoffUntil: Date;
      healthStatus: SourceHealthStatus;
    };

export interface PolitePollerOptions {
  runtimeEnv: RuntimeEnv;
  fetchFn?: typeof fetch;
  randomFn?: () => number;
  nowFn?: () => Date;
  requestUrlOverride?: string;
}

const DEFAULT_USER_AGENT = 'SonrisaPulseAlerts/0.1 (ops@sonrisa.dev)';
const DEFAULT_TIMEOUT_MS = 12_000;

/**
 * Polite HTTP poller enforcing per-request timeouts (`AbortSignal.timeout`),
 * compliant `User-Agent` header (mandatory for SEC EDGAR & NOAA/NWS),
 * conditional `ETag` / `If-Modified-Since` caching (`304` short-circuit),
 * and exponential backoff with jitter on `429` / `5xx` / network failures.
 */
export async function pollSourceEndpoint(
  source: PollableSourceTarget,
  options: PolitePollerOptions,
): Promise<HttpPollResult> {
  const fetchImpl = options.fetchFn ?? globalThis.fetch;
  const now = options.nowFn ? options.nowFn() : new Date();
  const userAgent = options.runtimeEnv.getStringOrDefault(
    ENV_KEYS.POLLING_USER_AGENT,
    DEFAULT_USER_AGENT,
  );
  const timeoutMs = options.runtimeEnv.getNumber(
    ENV_KEYS.POLLING_HTTP_TIMEOUT_MS,
    DEFAULT_TIMEOUT_MS,
  );

  const headers = new Headers({
    'User-Agent': userAgent,
    Accept: 'application/json, application/geo+json, application/atom+xml, application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
  });

  if (source.etag) {
    headers.set('If-None-Match', source.etag);
  }
  if (source.lastModified) {
    headers.set('If-Modified-Since', source.lastModified);
  }

  const targetUrl = options.requestUrlOverride ?? source.endpointUrl;

  try {
    const response = await fetchImpl(targetUrl, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(timeoutMs),
    });

    const nextEtag = response.headers.get('etag') ?? source.etag;
    const nextLastModified = response.headers.get('last-modified') ?? source.lastModified;

    if (response.status === 304) {
      return {
        kind: 'not_modified',
        statusCode: 304,
        etag: nextEtag,
        lastModified: nextLastModified,
      };
    }

    if (response.ok) {
      const bodyText = await response.text();
      return {
        kind: 'ok',
        statusCode: response.status,
        bodyText,
        contentType: response.headers.get('content-type'),
        etag: nextEtag,
        lastModified: nextLastModified,
      };
    }

    const nextFailures = source.consecutiveFailures + 1;
    const backoffMs = computePoliteBackoffMs({
      consecutiveFailures: nextFailures,
      retryAfterHeader: response.headers.get('retry-after'),
      randomFn: options.randomFn,
      nowMs: now.getTime(),
    });

    return {
      kind: 'error',
      statusCode: response.status,
      errorMessage: `HTTP ${response.status} ${response.statusText || 'Error'}`.trim(),
      consecutiveFailures: nextFailures,
      backoffUntil: new Date(now.getTime() + backoffMs),
      healthStatus: deriveSourceHealthStatus(nextFailures),
    };
  } catch (err) {
    const wrapped = new Error(`Network/timeout failure polling source "${source.slug}"`, {
      cause: err,
    });
    const nextFailures = source.consecutiveFailures + 1;
    const backoffMs = computePoliteBackoffMs({
      consecutiveFailures: nextFailures,
      randomFn: options.randomFn,
      nowMs: now.getTime(),
    });

    return {
      kind: 'error',
      statusCode: null,
      errorMessage:
        err instanceof Error ? `${wrapped.message}: ${err.message}` : wrapped.message,
      consecutiveFailures: nextFailures,
      backoffUntil: new Date(now.getTime() + backoffMs),
      healthStatus: deriveSourceHealthStatus(nextFailures),
    };
  }
}
