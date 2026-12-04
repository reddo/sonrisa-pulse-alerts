import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.ts';
import { resolveApiRuntimeConfig } from '../src/config.ts';

describe('@sonrisa/api healthcheck, graceful shutdown state & port/CORS config', () => {
  it('returns ok status and supported v1 categories from @sonrisa/shared', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.ready).toBe(true);
    expect(res.body.supportedCategories).toEqual([
      'breaking_news',
      'market_movement',
      'natural_disaster',
    ]);
  });

  it('returns 503 shutting_down when graceful shutdown is in progress', async () => {
    const app = createApp({ isShuttingDown: () => true });
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(503);
    expect(res.body.status).toBe('shutting_down');
    expect(res.body.ready).toBe(false);
  });

  it('resolves port and web origin from .env variables and overrides via CLI flags', () => {
    expect(resolveApiRuntimeConfig([], {})).toEqual({
      port: 4000,
      apiBaseUrl: 'http://localhost:4000',
      webOrigins: ['http://localhost:5173'],
      googleRedirectUri: 'http://localhost:4000/api/v1/auth/google/callback',
    });

    expect(
      resolveApiRuntimeConfig([], {
        PORT: '4100',
        WEB_PORT: '5180',
        WEB_ORIGIN: '',
        API_BASE_URL: '',
        GOOGLE_REDIRECT_URI: '',
      }),
    ).toEqual({
      port: 4100,
      apiBaseUrl: 'http://localhost:4100',
      webOrigins: ['http://localhost:5180'],
      googleRedirectUri: 'http://localhost:4100/api/v1/auth/google/callback',
    });

    expect(
      resolveApiRuntimeConfig(['--', '--port', '4200', '--web-port', '5190'], {
        PORT: '4100',
        WEB_ORIGIN: 'http://localhost:5173',
      }),
    ).toEqual({
      port: 4200,
      apiBaseUrl: 'http://localhost:4200',
      webOrigins: ['http://localhost:5190'],
      googleRedirectUri: 'http://localhost:4200/api/v1/auth/google/callback',
    });
  });

  it('applies configured CORS origin and Helmet security headers on API responses', async () => {
    const app = createApp({ webOrigins: ['http://localhost:5199'] });
    const res = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'http://localhost:5199');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5199');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});
