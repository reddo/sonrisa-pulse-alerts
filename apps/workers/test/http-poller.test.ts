import { describe, expect, it, vi } from 'vitest';
import { ENV_KEYS, RuntimeEnv } from '@sonrisa/shared';
import { pollSourceEndpoint } from '../src/ingest/http-poller.ts';

describe('@sonrisa/workers polite HTTP poller', () => {
  const baseSource = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    slug: 'sec-edgar-current-8k',
    endpointUrl: 'https://www.sec.gov/cgi-bin/browse-edgar?output=atom',
    etag: '"etag-v1"',
    lastModified: 'Fri, 04 Dec 2026 10:00:00 GMT',
    consecutiveFailures: 0,
  };

  it('sends mandatory User-Agent, If-None-Match, If-Modified-Since, and short-circuits on 304', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      expect(headers.get('user-agent')).toBe('SonrisaTest/1.0 (ops@test.org)');
      expect(headers.get('if-none-match')).toBe('"etag-v1"');
      expect(headers.get('if-modified-since')).toBe('Fri, 04 Dec 2026 10:00:00 GMT');
      expect(init?.signal).toBeDefined();

      return new Response(null, { status: 304 });
    });

    const res = await pollSourceEndpoint(baseSource, {
      runtimeEnv: RuntimeEnv.from({
        [ENV_KEYS.POLLING_USER_AGENT]: 'SonrisaTest/1.0 (ops@test.org)',
      }),
      fetchFn: fetchMock as unknown as typeof fetch,
    });

    expect(res).toEqual({
      kind: 'not_modified',
      statusCode: 304,
      etag: '"etag-v1"',
      lastModified: 'Fri, 04 Dec 2026 10:00:00 GMT',
    });
  });

  it('applies Retry-After backoff and degrades health status on repeated 429 rate limits', async () => {
    const fixedNow = new Date('2026-12-04T12:00:00.000Z');
    const fetchMock = vi.fn(async () => {
      return new Response('Too Many Requests', {
        status: 429,
        statusText: 'Too Many Requests',
        headers: { 'Retry-After': '120' },
      });
    });

    const res = await pollSourceEndpoint(
      { ...baseSource, consecutiveFailures: 2 }, // 3rd failure -> degraded
      {
        runtimeEnv: RuntimeEnv.from({}),
        fetchFn: fetchMock as unknown as typeof fetch,
        nowFn: () => fixedNow,
        randomFn: () => 0.5,
      },
    );

    expect(res.kind).toBe('error');
    if (res.kind === 'error') {
      expect(res.statusCode).toBe(429);
      expect(res.consecutiveFailures).toBe(3);
      expect(res.healthStatus).toBe('degraded');
      expect(res.backoffUntil.toISOString()).toBe('2026-12-04T12:02:00.000Z');
    }
  });
});
