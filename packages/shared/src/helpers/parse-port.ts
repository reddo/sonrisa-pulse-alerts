/**
 * Parses and validates an optional TCP port number (`1..65535`) from raw string input.
 */
export function parsePort(raw: string | undefined, label: string): number | undefined {
  if (raw === undefined || raw.trim() === '') {
    return undefined;
  }
  const parsed = Number(raw.trim());
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error(`Invalid ${label}: "${raw}". Expected an integer between 1 and 65535.`);
  }
  return parsed;
}
