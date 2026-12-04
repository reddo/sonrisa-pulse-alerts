/**
 * Converts snake_case or kebab-case contract identifiers (e.g., `breaking_news`,
 * `natural-disaster`) into human-readable Title Case labels (`Breaking News`).
 */
export function formatIdentifierLabel(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }

  return trimmed
    .split(/[_-\s]+/)
    .filter(Boolean)
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1).toLowerCase())
    .join(' ');
}
