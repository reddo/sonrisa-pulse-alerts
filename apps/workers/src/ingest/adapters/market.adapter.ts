import type { Severity } from '@sonrisa/shared';
import {
  extractTickerAndEntityTokens,
  matchCanonicalTopics,
} from '../../helpers/topic-entity-extractor.ts';
import {
  parseXmlDocument,
  safeIsoTimestamp,
  stripHtmlTags,
  toArray,
  type AdapterParseContext,
  type NormalizedEventJobPayload,
  type SourceFeedAdapter,
} from './types.ts';

/**
 * SEC EDGAR Atom Feed Adapter (Form 8-K & Material Filings)
 */
export const secEdgarAdapter: SourceFeedAdapter = {
  adapterType: 'sec_edgar',
  parse({ source, bodyText, topicDictionaries }: AdapterParseContext): NormalizedEventJobPayload[] {
    const doc = parseXmlDocument(bodyText);
    const feed = doc.feed as { entry?: unknown } | undefined;
    const entries = toArray(feed?.entry).slice(0, 30) as Array<Record<string, unknown>>;
    const results: NormalizedEventJobPayload[] = [];

    for (const entry of entries) {
      const title = typeof entry.title === 'string' ? entry.title.trim() : '';
      if (!title) continue;

      const id = typeof entry.id === 'string' ? entry.id.trim() : undefined;
      const linkObj = entry.link as Record<string, unknown> | undefined;
      const linkHref =
        typeof linkObj?.['@_href'] === 'string' ? String(linkObj['@_href']) : source.endpointUrl;

      const summaryRaw = entry.summary;
      const summaryText =
        typeof summaryRaw === 'string'
          ? summaryRaw
          : typeof (summaryRaw as Record<string, unknown> | undefined)?.['#text'] === 'string'
            ? String((summaryRaw as Record<string, unknown>)['#text'])
            : undefined;

      // Example EDGAR title: "8-K - NVIDIA CORP (0001045810) (Filer)"
      const cikMatch = /\((\d{10})\)/.exec(title);
      const companyMatch = /^.*?-\s+([^(]+)\(/.exec(title);
      const seedEntities: string[] = [];
      if (companyMatch?.[1]?.trim()) {
        seedEntities.push(companyMatch[1].trim());
      }
      if (cikMatch?.[1]) {
        seedEntities.push(`CIK:${cikMatch[1]}`);
      }

      const combinedText = `${title} ${summaryText ?? ''}`;
      results.push({
        sourceId: source.id,
        externalId: id ?? linkHref,
        sourceUrl: linkHref,
        title,
        summary: stripHtmlTags(summaryText),
        occurredAtIso: safeIsoTimestamp(
          typeof entry.updated === 'string' ? entry.updated : undefined,
        ),
        category: 'market_movement',
        topics: matchCanonicalTopics(combinedText, topicDictionaries, ['8-k', 'filing']),
        entities: extractTickerAndEntityTokens(combinedText, seedEntities),
        metrics: {},
        region: 'US',
        geo: null,
        severity: source.defaultSeverity,
        rawPayload: entry,
      });
    }

    return results;
  },
};

function deriveMoveSeverity(absPct: number, fallback: Severity): Severity {
  if (absPct >= 10) return 'critical';
  if (absPct >= 6) return 'high';
  return fallback;
}

/**
 * Public Crypto (CoinGecko) & Reference FX (Frankfurter) Spot Adapter
 */
export const cryptoFxAdapter: SourceFeedAdapter = {
  adapterType: 'crypto_fx',
  parse({ source, bodyText, topicDictionaries }: AdapterParseContext): NormalizedEventJobPayload[] {
    const parsed = JSON.parse(bodyText) as unknown;
    const provider = String(source.adapterConfig.provider ?? 'coingecko');
    const minAbsMove1h = Number(source.adapterConfig.minAbsPctMove1h ?? 2.0);
    const results: NormalizedEventJobPayload[] = [];

    // 1. CoinGecko `/coins/markets` array payload
    if (Array.isArray(parsed)) {
      for (const coin of parsed as Array<Record<string, unknown>>) {
        const symbol = typeof coin.symbol === 'string' ? coin.symbol.toUpperCase() : '';
        const name = typeof coin.name === 'string' ? coin.name : symbol;
        const price = Number(coin.current_price);
        const pct1h = Number(coin.price_change_percentage_1h_in_currency);
        const pct24h = Number(coin.price_change_percentage_24h);
        const effectivePct = Number.isFinite(pct1h) ? pct1h : pct24h;

        if (!symbol || !Number.isFinite(price) || !Number.isFinite(effectivePct)) {
          continue;
        }

        // Only emit canonical market movement events when move threshold is exceeded
        if (Math.abs(effectivePct) < minAbsMove1h && Math.abs(pct24h || 0) < 4.0) {
          continue;
        }

        const roundedPct = Number(effectivePct.toFixed(2));
        const sign = roundedPct >= 0 ? '+' : '';
        const hourBucket = new Date().toISOString().slice(0, 13); // 1h bucket idempotency key
        const title = `${name} (${symbol}) moves ${sign}${roundedPct}% to $${price}`;

        results.push({
          sourceId: source.id,
          externalId: `${symbol}:${hourBucket}:${roundedPct >= 0 ? 'up' : 'down'}`,
          sourceUrl: `https://www.coingecko.com/en/coins/${String(coin.id ?? symbol.toLowerCase())}`,
          title,
          summary: `Spot USD price $${price} (${sign}${roundedPct}% move).`,
          occurredAtIso: safeIsoTimestamp(
            typeof coin.last_updated === 'string' ? coin.last_updated : undefined,
          ),
          category: 'market_movement',
          topics: matchCanonicalTopics(title, topicDictionaries, ['crypto', symbol.toLowerCase()]),
          entities: [symbol],
          metrics: {
            price,
            pctChange: roundedPct,
          },
          region: null,
          geo: null,
          severity: deriveMoveSeverity(Math.abs(roundedPct), source.defaultSeverity),
          rawPayload: coin,
        });
      }
      return results;
    }

    // 2. Frankfurter FX `{ amount, base, date, rates }` object payload
    if (provider === 'frankfurter' && parsed && typeof parsed === 'object') {
      const fx = parsed as { base?: string; date?: string; rates?: Record<string, number> };
      const base = fx.base ?? 'USD';
      const rates = fx.rates ?? {};

      for (const [quote, rate] of Object.entries(rates)) {
        if (typeof rate !== 'number' || !Number.isFinite(rate)) continue;
        const pair = `${base}/${quote}`;
        const title = `ECB FX Reference Rate ${pair}: ${rate}`;
        results.push({
          sourceId: source.id,
          externalId: `${pair}:${fx.date ?? new Date().toISOString().slice(0, 10)}`,
          sourceUrl: 'https://www.frankfurter.app/',
          title,
          occurredAtIso: safeIsoTimestamp(fx.date ? `${fx.date}T16:00:00Z` : undefined),
          category: 'market_movement',
          topics: matchCanonicalTopics(title, topicDictionaries, ['fx']),
          entities: [pair, base, quote],
          metrics: { rate },
          region: null,
          geo: null,
          severity: source.defaultSeverity,
          rawPayload: { base, quote, rate, date: fx.date },
        });
      }
    }

    return results;
  },
};
