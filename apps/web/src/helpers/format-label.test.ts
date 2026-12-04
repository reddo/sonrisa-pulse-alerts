import { describe, expect, it } from 'vitest';
import { formatIdentifierLabel } from './format-label';

describe('formatIdentifierLabel', () => {
  it('formats snake_case and kebab-case identifiers into Title Case', () => {
    expect(formatIdentifierLabel('breaking_news')).toBe('Breaking News');
    expect(formatIdentifierLabel('natural-disaster')).toBe('Natural Disaster');
    expect(formatIdentifierLabel('  ops_admin  ')).toBe('Ops Admin');
    expect(formatIdentifierLabel('')).toBe('');
  });
});
