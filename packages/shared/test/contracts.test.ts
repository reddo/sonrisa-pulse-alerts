import { describe, expect, it } from 'vitest';
import {
  CreateAlertRuleInputSchema,
  ListCanonicalEventsQuerySchema,
  PreProvisionMemberInputSchema,
  ServiceTokenScopeSchema,
  UpdateAlertRuleInputSchema,
  UpdateSourceInputSchema,
  evaluateConfirmationPolicy,
  expandEnvPlaceholders,
  matchesFlatAlertRule,
  parsePort,
  resolveServiceUrls,
} from '../src/index.ts';

describe('@sonrisa/shared confirmation policy', () => {
  it('confirms critical events immediately on 1 authoritative source (weight >= 8) or combined >= 10', () => {
    expect(
      evaluateConfirmationPolicy({
        severity: 'critical',
        sourceWeights: { usgs: 9 },
      }),
    ).toEqual({
      confirmationState: 'confirmed',
      distinctSourceCount: 1,
      combinedWeight: 9,
      maxSourceWeight: 9,
    });

    expect(
      evaluateConfirmationPolicy({
        severity: 'critical',
        sourceWeights: { rssA: 5 },
      }).confirmationState,
    ).toBe('unconfirmed');

    expect(
      evaluateConfirmationPolicy({
        severity: 'critical',
        sourceWeights: { rssA: 5, rssB: 5 },
      }).confirmationState,
    ).toBe('confirmed');
  });

  it('confirms high events when combined distinct-source weight >= 10', () => {
    expect(
      evaluateConfirmationPolicy({
        severity: 'high',
        sourceWeights: { noaa: 9 },
      }).confirmationState,
    ).toBe('unconfirmed');

    expect(
      evaluateConfirmationPolicy({
        severity: 'high',
        sourceWeights: { noaa: 9, gdacs: 3 },
      }).confirmationState,
    ).toBe('confirmed');
  });

  it('requires >= 2 distinct sources AND combined weight >= 8 for standard events', () => {
    expect(
      evaluateConfirmationPolicy({
        severity: 'standard',
        sourceWeights: { edgar: 10 },
      }).confirmationState,
    ).toBe('unconfirmed');

    expect(
      evaluateConfirmationPolicy({
        severity: 'standard',
        sourceWeights: { feed1: 4, feed2: 3 },
      }).confirmationState,
    ).toBe('unconfirmed');

    expect(
      evaluateConfirmationPolicy({
        severity: 'standard',
        sourceWeights: { feed1: 5, feed2: 4 },
      }).confirmationState,
    ).toBe('confirmed');
  });
});

describe('@sonrisa/shared Zod 4 contracts, derived schemas & helpers', () => {
  const baseRule = {
    enabled: true,
    category: 'natural_disaster' as const,
    keywordOrTopic: 'earthquake',
    entity: null,
    region: 'California',
    threshold: { metric: 'magnitude', operator: 'gte' as const, value: 5.5 },
  };

  it('matches when all specified flat criteria match', () => {
    expect(
      matchesFlatAlertRule(baseRule, {
        category: 'natural_disaster',
        title: 'M 6.1 Earthquake near Northern California',
        topics: ['seismic', 'earthquake'],
        entities: ['earthquake'],
        region: 'Northern California, US',
        metrics: { magnitude: 6.1 },
      }),
    ).toBe(true);
  });

  it('fails when rule specifies region or threshold and incoming event lacks that field', () => {
    expect(
      matchesFlatAlertRule(baseRule, {
        category: 'natural_disaster',
        title: 'M 6.1 Earthquake',
        topics: ['earthquake'],
        entities: ['earthquake'],
        region: null,
        metrics: { magnitude: 6.1 },
      }),
    ).toBe(false);

    expect(
      matchesFlatAlertRule(baseRule, {
        category: 'natural_disaster',
        title: 'Earthquake report in California',
        topics: ['earthquake'],
        entities: ['earthquake'],
        region: 'California',
        metrics: {},
      }),
    ).toBe(false);
  });

  it('validates CreateAlertRuleInputSchema and keeps omitted keys undefined in UpdateAlertRuleInputSchema', () => {
    const invalid = CreateAlertRuleInputSchema.safeParse({
      name: 'Empty rule',
      destinationIds: ['550e8400-e29b-41d4-a716-446655440000'],
    });
    expect(invalid.success).toBe(false);

    const valid = CreateAlertRuleInputSchema.safeParse({
      name: 'BTC 5% Move',
      category: 'market_movement',
      entity: 'BTC',
      threshold: { metric: 'pctChange', operator: 'abs_gte', value: 5 },
      destinationIds: ['550e8400-e29b-41d4-a716-446655440000'],
    });
    expect(valid.success).toBe(true);

    // Ensure Zod 4 partial update does not inject defaults for omitted keys
    const patchParsed = UpdateAlertRuleInputSchema.safeParse({ name: 'Renamed Rule' });
    expect(patchParsed.success).toBe(true);
    if (patchParsed.success) {
      expect(patchParsed.data).toEqual({ name: 'Renamed Rule' });
      expect(patchParsed.data.enabled).toBeUndefined();
    }

    const sourcePatch = UpdateSourceInputSchema.safeParse({ weight: 9 });
    expect(sourcePatch.success).toBe(true);
    if (sourcePatch.success) {
      expect(sourcePatch.data).toEqual({ weight: 9 });
      expect(sourcePatch.data.enabled).toBeUndefined();
    }
  });

  it('normalizes pre-provisioned member emails and validates query boundary schemas', () => {
    const memberParsed = PreProvisionMemberInputSchema.safeParse({
      email: '  Alice@Sonrisa.Dev  ',
    });
    expect(memberParsed.success).toBe(true);
    if (memberParsed.success) {
      expect(memberParsed.data).toEqual({ email: 'alice@sonrisa.dev', role: 'member' });
    }

    const emptyQuery = ListCanonicalEventsQuerySchema.safeParse({});
    expect(emptyQuery.success).toBe(true);
    if (emptyQuery.success) {
      expect(emptyQuery.data.limit).toBe(50);
    }

    const badQuery = ListCanonicalEventsQuerySchema.safeParse({
      sourceId: 'not-a-uuid',
    });
    expect(badQuery.success).toBe(false);

    const goodQuery = ListCanonicalEventsQuerySchema.safeParse({
      limit: '999',
      sourceId: '550e8400-e29b-41d4-a716-446655440000',
    });
    expect(goodQuery.success).toBe(true);
    if (goodQuery.success) {
      expect(goodQuery.data.limit).toBe(200);
    }
  });

  it('validates scoped service token scopes', () => {
    expect(ServiceTokenScopeSchema.safeParse('integrations:consume:slack').success).toBe(true);
    expect(ServiceTokenScopeSchema.safeParse('integrations:consume:*').success).toBe(true);
    expect(ServiceTokenScopeSchema.safeParse('integrations:report').success).toBe(true);
    expect(ServiceTokenScopeSchema.safeParse('admin:write').success).toBe(false);
  });

  it('validates parsePort, expandEnvPlaceholders, and resolveServiceUrls helpers', () => {
    expect(parsePort('  8080 ', 'PORT')).toBe(8080);
    expect(parsePort('', 'PORT')).toBeUndefined();
    expect(() => parsePort('70000', 'PORT')).toThrow(/Invalid PORT/);
    expect(expandEnvPlaceholders('http://localhost:${PORT}/api', { PORT: '4500' })).toBe(
      'http://localhost:4500/api',
    );

    const derived = resolveServiceUrls({
      PORT: '4500',
      WEB_PORT: '5200',
      WEB_ORIGIN: '',
      API_BASE_URL: '',
      GOOGLE_REDIRECT_URI: '',
      POSTGRES_USER: 'sonrisa',
      POSTGRES_PASSWORD: 'secret',
      POSTGRES_HOST: 'localhost',
      POSTGRES_PORT: '5433',
      POSTGRES_DB: 'sonrisa_pulse',
      DATABASE_URL: '',
    });

    expect(derived).toEqual({
      apiPort: 4500,
      webPort: 5200,
      apiBaseUrl: 'http://localhost:4500',
      webOrigins: ['http://localhost:5200'],
      googleRedirectUri: 'http://localhost:4500/api/v1/auth/google/callback',
      databaseUrl: 'postgres://sonrisa:secret@localhost:5433/sonrisa_pulse',
    });
  });
});
