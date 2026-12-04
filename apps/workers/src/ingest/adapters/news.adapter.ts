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

function readTextValue(val: unknown): string {
  if (typeof val === 'string') return val.trim();
  if (val && typeof val === 'object' && '#text' in val) {
    return String((val as Record<string, unknown>)['#text'] ?? '').trim();
  }
  return '';
}

function resolveEntryLink(rawLink: unknown, fallback: string): string {
  if (typeof rawLink === 'string' && rawLink.trim().startsWith('http')) {
    return rawLink.trim();
  }
  for (const candidate of toArray(rawLink)) {
    if (typeof candidate === 'string' && candidate.trim().startsWith('http')) {
      return candidate.trim();
    }
    if (candidate && typeof candidate === 'object') {
      const href = (candidate as Record<string, unknown>)['@_href'];
      if (typeof href === 'string' && href.trim().startsWith('http')) {
        return href.trim();
      }
    }
  }
  return fallback;
}

/**
 * Universal RSS 2.0 & Atom 1.0 XML Feed Adapter (Breaking News & Financial Publisher RSS)
 */
export const rssAtomAdapter: SourceFeedAdapter = {
  adapterType: 'rss_atom',
  parse({ source, bodyText, topicDictionaries }: AdapterParseContext): NormalizedEventJobPayload[] {
    const doc = parseXmlDocument(bodyText);
    const rssChannel = (doc.rss as { channel?: { item?: unknown } } | undefined)?.channel;
    const atomFeed = doc.feed as { entry?: unknown } | undefined;

    const rawItems = rssChannel?.item
      ? toArray(rssChannel.item)
      : toArray(atomFeed?.entry);

    const items = (rawItems.slice(0, 25) as Array<Record<string, unknown>>);
    const results: NormalizedEventJobPayload[] = [];

    for (const item of items) {
      const title = readTextValue(item.title);
      if (!title) continue;

      const link = resolveEntryLink(item.link, source.endpointUrl);
      const guid = readTextValue(item.guid) || readTextValue(item.id) || link;
      const summary = stripHtmlTags(
        readTextValue(item.description) || readTextValue(item.summary) || readTextValue(item.content),
      );
      const pubDate =
        readTextValue(item.pubDate) ||
        readTextValue(item.published) ||
        readTextValue(item.updated);

      const feedCategories = toArray(item.category)
        .map((c) => {
          if (typeof c === 'string') return c.trim().toLowerCase();
          if (c && typeof c === 'object') {
            return String(
              (c as Record<string, unknown>)['@_term'] ??
                (c as Record<string, unknown>)['#text'] ??
                '',
            )
              .trim()
              .toLowerCase();
          }
          return '';
        })
        .filter(Boolean)
        .slice(0, 4);

      const fullText = `${title} ${summary ?? ''}`;
      results.push({
        sourceId: source.id,
        externalId: guid,
        sourceUrl: link,
        title,
        summary,
        occurredAtIso: safeIsoTimestamp(pubDate),
        category: source.category,
        topics: matchCanonicalTopics(fullText, topicDictionaries, feedCategories),
        entities: extractTickerAndEntityTokens(fullText),
        metrics: {},
        region: null,
        geo: null,
        severity: source.defaultSeverity,
        rawPayload: item,
      });
    }

    return results;
  },
};

function parseGdeltCompactTimestamp(seendate: string | undefined): string {
  // GDELT DOC 2.0 format: "20261204T183000Z"
  if (seendate && /^\d{8}T\d{6}Z$/.test(seendate)) {
    const iso = `${seendate.slice(0, 4)}-${seendate.slice(4, 6)}-${seendate.slice(6, 8)}T${seendate.slice(9, 11)}:${seendate.slice(11, 13)}:${seendate.slice(13, 15)}Z`;
    return safeIsoTimestamp(iso);
  }
  return safeIsoTimestamp(seendate);
}

/**
 * GDELT Project DOC 2.0 ArtList JSON Adapter
 */
export const gdeltAdapter: SourceFeedAdapter = {
  adapterType: 'gdelt',
  parse({ source, bodyText, topicDictionaries }: AdapterParseContext): NormalizedEventJobPayload[] {
    const parsed = JSON.parse(bodyText) as {
      articles?: Array<{
        url?: string;
        title?: string;
        seendate?: string;
        domain?: string;
        sourcecountry?: string;
      }>;
    };

    const articles = Array.isArray(parsed.articles) ? parsed.articles.slice(0, 25) : [];
    const results: NormalizedEventJobPayload[] = [];

    for (const art of articles) {
      const title = art.title?.trim();
      const url = art.url?.trim();
      if (!title || !url) continue;

      results.push({
        sourceId: source.id,
        externalId: url,
        sourceUrl: url,
        title,
        summary: art.domain ? `Indexed via GDELT (${art.domain})` : undefined,
        occurredAtIso: parseGdeltCompactTimestamp(art.seendate),
        category: 'breaking_news',
        topics: matchCanonicalTopics(title, topicDictionaries),
        entities: extractTickerAndEntityTokens(title),
        metrics: {},
        region: art.sourcecountry?.trim() || null,
        geo: null,
        severity: source.defaultSeverity,
        rawPayload: art as unknown as Record<string, unknown>,
      });
    }

    return results;
  },
};

/**
 * Optional NewsData.io Free-Tier Breaking News JSON Adapter
 */
export const newsdataAdapter: SourceFeedAdapter = {
  adapterType: 'newsdata',
  parse({ source, bodyText, topicDictionaries }: AdapterParseContext): NormalizedEventJobPayload[] {
    const parsed = JSON.parse(bodyText) as {
      results?: Array<{
        article_id?: string;
        title?: string;
        link?: string;
        description?: string | null;
        pubDate?: string;
        country?: string[];
        category?: string[];
      }>;
    };

    const articles = Array.isArray(parsed.results) ? parsed.results.slice(0, 20) : [];
    const results: NormalizedEventJobPayload[] = [];

    for (const art of articles) {
      const title = art.title?.trim();
      const link = art.link?.trim();
      if (!title || !link) continue;

      const fullText = `${title} ${art.description ?? ''}`;
      results.push({
        sourceId: source.id,
        externalId: art.article_id ?? link,
        sourceUrl: link,
        title,
        summary: stripHtmlTags(art.description),
        occurredAtIso: safeIsoTimestamp(art.pubDate),
        category: 'breaking_news',
        topics: matchCanonicalTopics(fullText, topicDictionaries, art.category ?? []),
        entities: extractTickerAndEntityTokens(fullText),
        metrics: {},
        region: art.country?.[0] ?? null,
        geo: null,
        severity: source.defaultSeverity,
        rawPayload: art as unknown as Record<string, unknown>,
      });
    }

    return results;
  },
};
