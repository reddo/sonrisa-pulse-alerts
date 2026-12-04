import { describe, expect, it } from 'vitest';
import type { SourceRow } from '@sonrisa/db';
import { getSourceFeedAdapter } from '../src/ingest/adapters/registry.ts';
import { isSourceDueForPoll } from '../src/ingest/ingest-runner.ts';

const TOPIC_DICT = [
  { slug: 'seismic-activity', keywords: ['earthquake', 'tsunami'] },
  { slug: 'central-banks-rates', keywords: ['interest rate', 'ecb'] },
];

const BASE_SOURCE_CTX = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  slug: 'test-source',
  name: 'Test Source',
  category: 'natural_disaster' as const,
  defaultSeverity: 'standard' as const,
  endpointUrl: 'https://example.org/feed',
  adapterConfig: {},
};

describe('@sonrisa/workers free data source normalizers & scheduler checks', () => {
  it('normalizes USGS GeoJSON earthquake features and promotes severity by magnitude', () => {
    const adapter = getSourceFeedAdapter('usgs_geojson')!;
    const drafts = adapter.parse({
      source: BASE_SOURCE_CTX,
      topicDictionaries: TOPIC_DICT,
      bodyText: JSON.stringify({
        type: 'FeatureCollection',
        features: [
          {
            id: 'nc750001',
            properties: {
              mag: 7.2,
              place: '45 km W of Ferndale, California',
              time: Date.parse('2026-12-04T18:00:00Z'),
              url: 'https://earthquake.usgs.gov/earthquakes/eventpage/nc750001',
              title: 'M 7.2 - 45 km W of Ferndale, California',
              tsunami: 1,
            },
            geometry: {
              type: 'Point',
              coordinates: [-124.8, 40.5, 12.3],
            },
          },
        ],
      }),
    });

    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({
      externalId: 'nc750001',
      category: 'natural_disaster',
      severity: 'critical',
      metrics: { magnitude: 7.2 },
      region: '45 km W of Ferndale, California',
      geo: { lon: -124.8, lat: 40.5 },
      entities: ['earthquake', 'tsunami'],
    });
    expect(drafts[0]!.topics).toContain('seismic-activity');
  });

  it('normalizes NOAA/NWS Extreme CAP-JSON alerts and GDACS Red GeoRSS items', () => {
    const noaa = getSourceFeedAdapter('noaa_nws')!;
    const noaaDrafts = noaa.parse({
      source: BASE_SOURCE_CTX,
      topicDictionaries: TOPIC_DICT,
      bodyText: JSON.stringify({
        features: [
          {
            id: 'urn:oid:2.49.0.1.840.0.1',
            properties: {
              id: 'urn:oid:2.49.0.1.840.0.1',
              event: 'Tornado Warning',
              headline: 'Tornado Warning issued December 4 for Oklahoma County',
              description: 'Take shelter immediately.',
              areaDesc: 'Oklahoma County, OK',
              severity: 'Extreme',
              effective: '2026-12-04T19:00:00Z',
              '@id': 'https://api.weather.gov/alerts/urn:oid:1',
            },
            geometry: {
              type: 'Point',
              coordinates: [-97.51, 35.46],
            },
          },
        ],
      }),
    });
    expect(noaaDrafts[0]).toMatchObject({
      severity: 'critical',
      region: 'Oklahoma County, OK',
      entities: ['tornado'],
      geo: { lon: -97.51, lat: 35.46 },
    });

    const gdacs = getSourceFeedAdapter('gdacs')!;
    const gdacsDrafts = gdacs.parse({
      source: BASE_SOURCE_CTX,
      topicDictionaries: TOPIC_DICT,
      bodyText: `<?xml version="1.0" encoding="UTF-8"?>
        <rss version="2.0" xmlns:gdacs="http://www.gdacs.org" xmlns:georss="http://www.georss.org/georss">
          <channel>
            <item>
              <title>Red earthquake alert (Magnitude 6.8M) in Chile</title>
              <link>https://www.gdacs.org/report.aspx?eventid=101</link>
              <guid>EQ101</guid>
              <pubDate>Fri, 04 Dec 2026 18:10:00 GMT</pubDate>
              <gdacs:alertlevel>Red</gdacs:alertlevel>
              <gdacs:eventtype>EQ</gdacs:eventtype>
              <gdacs:country>Chile</gdacs:country>
              <gdacs:severity value="6.8" unit="M" />
              <georss:point>-33.45 -70.66</georss:point>
            </item>
          </channel>
        </rss>`,
    });
    expect(gdacsDrafts[0]).toMatchObject({
      externalId: 'EQ101',
      severity: 'critical',
      region: 'Chile',
      entities: ['earthquake'],
      metrics: { magnitude: 6.8 },
      geo: { lat: -33.45, lon: -70.66 },
    });
  });

  it('normalizes SEC EDGAR 8-K Atom feeds and CoinGecko market moves', () => {
    const edgar = getSourceFeedAdapter('sec_edgar')!;
    const edgarDrafts = edgar.parse({
      source: { ...BASE_SOURCE_CTX, category: 'market_movement', defaultSeverity: 'high' },
      topicDictionaries: TOPIC_DICT,
      bodyText: `<?xml version="1.0" encoding="ISO-8859-1"?>
        <feed xmlns="http://www.w3.org/2005/Atom">
          <entry>
            <id>urn:tag:sec.gov,2008:accession-number=0001045810-26-000123</id>
            <title>8-K - NVIDIA CORP (0001045810) (Filer)</title>
            <link rel="alternate" href="https://www.sec.gov/Archives/edgar/data/1045810/index.htm" />
            <summary type="html">&lt;b&gt;Filed:&lt;/b&gt; 2026-12-04 Item 2.02 Results of Operations</summary>
            <updated>2026-12-04T21:05:00-05:00</updated>
          </entry>
        </feed>`,
    });
    expect(edgarDrafts[0]).toMatchObject({
      category: 'market_movement',
      region: 'US',
    });
    expect(edgarDrafts[0]!.entities).toContain('NVIDIA CORP');
    expect(edgarDrafts[0]!.entities).toContain('CIK:0001045810');

    const cryptoFx = getSourceFeedAdapter('crypto_fx')!;
    const cryptoDrafts = cryptoFx.parse({
      source: {
        ...BASE_SOURCE_CTX,
        category: 'market_movement',
        adapterConfig: { provider: 'coingecko', minAbsPctMove1h: 2.0 },
      },
      topicDictionaries: TOPIC_DICT,
      bodyText: JSON.stringify([
        {
          id: 'bitcoin',
          symbol: 'btc',
          name: 'Bitcoin',
          current_price: 98500,
          price_change_percentage_1h_in_currency: -6.45,
          price_change_percentage_24h: -7.1,
          last_updated: '2026-12-04T19:30:00Z',
        },
        {
          id: 'ethereum',
          symbol: 'eth',
          name: 'Ethereum',
          current_price: 3600,
          price_change_percentage_1h_in_currency: 0.3,
          price_change_percentage_24h: 0.8,
        },
      ]),
    });

    // Only BTC exceeds the move threshold; flat ETH tick is suppressed
    expect(cryptoDrafts).toHaveLength(1);
    expect(cryptoDrafts[0]).toMatchObject({
      entities: ['BTC'],
      severity: 'high',
      metrics: { price: 98500, pctChange: -6.45 },
    });
  });

  it('normalizes Publisher RSS 2.0 and GDELT DOC 2.0 compact timestamps', () => {
    const rss = getSourceFeedAdapter('rss_atom')!;
    const rssDrafts = rss.parse({
      source: { ...BASE_SOURCE_CTX, category: 'breaking_news' },
      topicDictionaries: TOPIC_DICT,
      bodyText: `<?xml version="1.0" encoding="UTF-8"?>
        <rss version="2.0">
          <channel>
            <item>
              <title>ECB signals interest rate cut in Frankfurt</title>
              <description>&lt;p&gt;Central bank policymakers meet.&lt;/p&gt;</description>
              <link>https://www.bbc.co.uk/news/business-100</link>
              <guid>bbc-100</guid>
              <pubDate>Fri, 04 Dec 2026 17:00:00 GMT</pubDate>
            </item>
          </channel>
        </rss>`,
    });
    expect(rssDrafts[0]).toMatchObject({
      externalId: 'bbc-100',
      category: 'breaking_news',
      summary: 'Central bank policymakers meet.',
    });
    expect(rssDrafts[0]!.topics).toContain('central-banks-rates');

    const gdelt = getSourceFeedAdapter('gdelt')!;
    const gdeltDrafts = gdelt.parse({
      source: { ...BASE_SOURCE_CTX, category: 'breaking_news' },
      topicDictionaries: TOPIC_DICT,
      bodyText: JSON.stringify({
        articles: [
          {
            url: 'https://reuters.com/world/story-1',
            title: 'ECB announces surprise interest rate cut',
            seendate: '20261204T183000Z',
            domain: 'reuters.com',
            sourcecountry: 'Germany',
          },
        ],
      }),
    });
    expect(gdeltDrafts[0]).toMatchObject({
      occurredAtIso: '2026-12-04T18:30:00.000Z',
      region: 'Germany',
    });
  });

  it('normalizes NASA EONET v3 events, Frankfurter FX reference rates, and NewsData.io payloads', () => {
    const eonet = getSourceFeedAdapter('nasa_eonet')!;
    const eonetDrafts = eonet.parse({
      source: BASE_SOURCE_CTX,
      topicDictionaries: TOPIC_DICT,
      bodyText: JSON.stringify({
        events: [
          {
            id: 'EONET_9901',
            title: 'Kilauea Volcano Eruption',
            categories: [{ id: 'volcanoes', title: 'Volcanoes' }],
            sources: [{ id: 'USGS', url: 'https://volcanoes.usgs.gov/kilauea' }],
            geometry: [
              {
                date: '2026-12-04T15:00:00Z',
                coordinates: [-155.28, 19.42],
                magnitudeValue: 3.5,
              },
            ],
          },
        ],
      }),
    });
    expect(eonetDrafts[0]).toMatchObject({
      externalId: 'EONET_9901',
      category: 'natural_disaster',
      entities: ['volcanoes'],
      metrics: { magnitude: 3.5 },
      geo: { lon: -155.28, lat: 19.42 },
    });

    const fx = getSourceFeedAdapter('crypto_fx')!;
    const fxDrafts = fx.parse({
      source: {
        ...BASE_SOURCE_CTX,
        category: 'market_movement',
        adapterConfig: { provider: 'frankfurter' },
      },
      topicDictionaries: TOPIC_DICT,
      bodyText: JSON.stringify({
        amount: 1,
        base: 'EUR',
        date: '2026-12-04',
        rates: { USD: 1.0542 },
      }),
    });
    expect(fxDrafts[0]).toMatchObject({
      externalId: 'EUR/USD:2026-12-04',
      category: 'market_movement',
      entities: ['EUR/USD', 'EUR', 'USD'],
      metrics: { rate: 1.0542 },
    });
    expect(fxDrafts[0]!.topics).toContain('central-banks-rates');

    const newsdata = getSourceFeedAdapter('newsdata')!;
    const newsdataDrafts = newsdata.parse({
      source: { ...BASE_SOURCE_CTX, category: 'breaking_news' },
      topicDictionaries: TOPIC_DICT,
      bodyText: JSON.stringify({
        results: [
          {
            article_id: 'nd-42',
            title: 'ECB Governing Council debates interest rate path',
            link: 'https://example.org/news/nd-42',
            description: '<b>Breaking:</b> Frankfurt briefing.',
            pubDate: '2026-12-04 16:00:00',
            country: ['germany'],
            category: ['business'],
          },
        ],
      }),
    });
    expect(newsdataDrafts[0]).toMatchObject({
      externalId: 'nd-42',
      category: 'breaking_news',
      summary: 'Breaking: Frankfurt briefing.',
      region: 'germany',
    });
    expect(newsdataDrafts[0]!.topics).toContain('central-banks-rates');
  });

  it('evaluates poll due-ness respecting pollIntervalSeconds, backoffUntil, and synthetic exclusion', () => {
    const now = new Date('2026-12-04T12:05:00Z');
    const baseRow = {
      enabled: true,
      adapterType: 'usgs_geojson',
      pollIntervalSeconds: 60,
      lastPolledAt: new Date('2026-12-04T12:03:00Z'),
      backoffUntil: null,
    } as unknown as SourceRow;

    expect(isSourceDueForPoll(baseRow, now)).toBe(true);
    expect(
      isSourceDueForPoll(
        { ...baseRow, lastPolledAt: new Date('2026-12-04T12:04:30Z') } as SourceRow,
        now,
      ),
    ).toBe(false);
    expect(
      isSourceDueForPoll(
        { ...baseRow, backoffUntil: new Date('2026-12-04T12:10:00Z') } as SourceRow,
        now,
      ),
    ).toBe(false);
    expect(
      isSourceDueForPoll({ ...baseRow, adapterType: 'synthetic' } as SourceRow, now),
    ).toBe(false);
  });
});
