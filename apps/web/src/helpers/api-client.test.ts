import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError, fetchApiJson } from './api-client';

describe('fetchApiJson', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('parses JSON response and includes credentials by default', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ status: 'ok' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const data = await fetchApiJson<{ status: string }>('/api/v1/health');
    expect(data).toEqual({ status: 'ok' });
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/v1/health',
      expect.objectContaining({ credentials: 'include' }),
    );
  });

  it('throws typed ApiClientError with code and fieldErrors on non-2xx responses', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          code: 'VALIDATION_ERROR',
          error: 'Request validation failed.',
          fieldErrors: { email: ['Invalid email address'] },
        }),
        {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );

    await expect(
      fetchApiJson('/api/v1/admin/members', {
        method: 'POST',
        body: JSON.stringify({ email: 'bad' }),
      }),
    ).rejects.toMatchObject({
      name: 'ApiClientError',
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      fieldErrors: { email: ['Invalid email address'] },
    } satisfies Partial<ApiClientError>);
  });
});
