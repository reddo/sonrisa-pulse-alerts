import { describe, expect, it } from 'vitest';
import {
  computeDedupFingerprint,
  generateServiceApiKey,
  sha256Hex,
} from '../src/index.ts';

describe('@sonrisa/db deduplication fingerprinting & token hashing', () => {
  it('clusters revised natural disaster coordinates within the ~0.5° spatial bucket', () => {
    const usgsInitial = computeDedupFingerprint({
      category: 'natural_disaster',
      title: 'M 5.8 - Northern California',
      entities: ['earthquake'],
      topics: ['seismic'],
      region: 'Northern California',
      geo: { lat: 40.42, lon: -124.38 },
      metrics: { magnitude: 5.8 },
    });

    const usgsRevision = computeDedupFingerprint({
      category: 'natural_disaster',
      title: 'M 6.1 - Offshore Ferndale, California',
      entities: ['earthquake'],
      topics: ['seismic', 'tsunami'],
      region: 'Ferndale, CA',
      geo: { lat: 40.49, lon: -124.44 },
      metrics: { magnitude: 6.1 },
    });

    expect(usgsInitial).toBe(usgsRevision);
  });

  it('separates opposite market movement directions while grouping corroborating moves', () => {
    const btcDrop1 = computeDedupFingerprint({
      category: 'market_movement',
      title: 'Bitcoin drops 6.2% in 1h',
      entities: ['BTC'],
      topics: ['crypto'],
      region: null,
      geo: null,
      metrics: { pctChange: -6.2 },
    });

    const btcDrop2 = computeDedupFingerprint({
      category: 'market_movement',
      title: 'Coinbase spot BTC slides -6.5%',
      entities: ['btc'],
      topics: ['crypto'],
      region: null,
      geo: null,
      metrics: { pctChange: -6.5 },
    });

    const btcRally = computeDedupFingerprint({
      category: 'market_movement',
      title: 'Bitcoin surges +7.0%',
      entities: ['BTC'],
      topics: ['crypto'],
      region: null,
      geo: null,
      metrics: { pctChange: 7.0 },
    });

    expect(btcDrop1).toBe(btcDrop2);
    expect(btcDrop1).not.toBe(btcRally);
  });

  it('generates prefixed service API keys and deterministic SHA-256 hashes', () => {
    const generated = generateServiceApiKey('slack');
    expect(generated.rawKey.startsWith('spa_svc_slack_')).toBe(true);
    expect(generated.keyHash).toBe(sha256Hex(generated.rawKey));
    expect(generated.keyPrefix).toBe(generated.rawKey.slice(0, 18));
  });
});
