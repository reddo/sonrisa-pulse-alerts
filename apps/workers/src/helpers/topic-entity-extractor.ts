export interface TopicKeywordEntry {
  slug: string;
  keywords: string[];
}

const COMMON_UPPERCASE_NOISE = new Set([
  'THE', 'AND', 'FOR', 'ARE', 'NOT', 'NEW', 'NOW', 'LIVE', 'BREAKING', 'NEWS',
  'ALERT', 'UPDATE', 'CEO', 'CFO', 'USA', 'GMT', 'UTC', 'EST', 'PST', 'GDP',
  'CPI', 'IPO', 'ETF', 'RSS', 'XML', 'API', 'SEC', 'FDA', 'EPA', 'WHO', 'NATO',
]);

const KNOWN_ASSET_AND_ORG_MAP: Record<string, string> = {
  bitcoin: 'BTC',
  btc: 'BTC',
  ethereum: 'ETH',
  eth: 'ETH',
  solana: 'SOL',
  federal: 'FED',
  ecb: 'ECB',
};

/**
 * Matches free-text headline + summary against configured canonical/workspace Topic dictionaries.
 */
export function matchCanonicalTopics(
  text: string,
  topics: TopicKeywordEntry[],
  seedTopics: string[] = [],
): string[] {
  const haystack = text.toLowerCase();
  const matched = new Set<string>(seedTopics.map((t) => t.trim().toLowerCase()).filter(Boolean));

  for (const topic of topics) {
    const hit = topic.keywords.some((kw) => haystack.includes(kw.toLowerCase()));
    if (hit) {
      matched.add(topic.slug);
    }
  }

  return Array.from(matched);
}

/**
 * Extracts explicit ticker symbols (`$AAPL`, `(NASDAQ: NVDA)`, `USD/JPY`) and known
 * asset/organization identifiers from feed text without polluting entities with uppercase stopwords.
 */
export function extractTickerAndEntityTokens(
  text: string,
  seedEntities: string[] = [],
): string[] {
  const entities = new Set<string>(seedEntities.map((e) => e.trim()).filter(Boolean));

  // 1. Cashtags (`$AAPL`, `$BTC`)
  for (const match of text.matchAll(/\$([A-Z]{2,6})\b/g)) {
    if (match[1]) entities.add(match[1]);
  }

  // 2. Exchange-qualified tickers (`(NASDAQ: NVDA)`, `(NYSE: TSLA)`)
  for (const match of text.matchAll(/\((?:NASDAQ|NYSE|AMEX|LSE|TSE):\s*([A-Z]{1,6})\)/gi)) {
    if (match[1]) entities.add(match[1].toUpperCase());
  }

  // 3. FX pairs (`USD/JPY`, `EUR/USD`)
  for (const match of text.matchAll(/\b([A-Z]{3}\/[A-Z]{3})\b/g)) {
    if (match[1]) entities.add(match[1].toUpperCase());
  }

  // 4. Known crypto/macro terms
  const words = text.toLowerCase().split(/[^a-z0-9]+/);
  for (const w of words) {
    const mapped = KNOWN_ASSET_AND_ORG_MAP[w];
    if (mapped && !COMMON_UPPERCASE_NOISE.has(mapped)) {
      entities.add(mapped);
    }
  }

  return Array.from(entities).slice(0, 10);
}
