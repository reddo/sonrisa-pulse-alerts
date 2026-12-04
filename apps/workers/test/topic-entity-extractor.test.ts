import { describe, expect, it } from 'vitest';
import {
  extractTickerAndEntityTokens,
  matchCanonicalTopics,
} from '../src/helpers/topic-entity-extractor.ts';

describe('@sonrisa/workers topic & entity extraction helpers', () => {
  it('tags matching canonical topics from headline and summary keywords', () => {
    const topics = matchCanonicalTopics(
      'ECB announces emergency interest rate decision amid eurozone inflation',
      [
        { slug: 'central-banks-rates', keywords: ['interest rate', 'ecb', 'fomc'] },
        { slug: 'seismic-activity', keywords: ['earthquake', 'tsunami'] },
      ],
      ['breaking'],
    );

    expect(topics).toEqual(['breaking', 'central-banks-rates']);
  });

  it('extracts cashtags, exchange tickers, FX pairs, and known assets cleanly', () => {
    const entities = extractTickerAndEntityTokens(
      'BREAKING: Nvidia (NASDAQ: NVDA) and $AAPL rally while Bitcoin and USD/JPY swing',
    );
    expect(entities).toContain('NVDA');
    expect(entities).toContain('AAPL');
    expect(entities).toContain('BTC');
    expect(entities).toContain('USD/JPY');
  });
});
