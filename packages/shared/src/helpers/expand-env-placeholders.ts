export interface RawEnvMap {
  [key: string]: string | undefined;
}

/**
 * Expands `${VAR}` placeholders in an environment string against the supplied map.
 */
export function expandEnvPlaceholders(value: string, env: RawEnvMap): string {
  return value.replace(/\$\{([A-Z0-9_]+)\}/gi, (_match, key: string) => env[key] ?? '');
}
