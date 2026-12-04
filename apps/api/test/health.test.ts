import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

describe('@sonrisa/api healthcheck scaffold', () => {
  it('returns ok status and supported v1 categories from @sonrisa/shared', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.supportedCategories).toEqual([
      'breaking_news',
      'market_movement',
      'natural_disaster',
    ]);
  });
});
