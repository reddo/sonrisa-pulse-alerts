export interface RawEnvMap {
  [key: string]: string | undefined;
}

export interface ResolvedServiceUrls {
  apiPort: number;
  webPort: number;
  apiBaseUrl: string;
  webOrigins: string[];
  googleRedirectUri: string;
  databaseUrl: string;
}

export interface ServiceUrlOverrides {
  apiPort?: number;
  webPort?: number;
  webOrigin?: string;
  apiBaseUrl?: string;
}

const DEFAULT_API_PORT = 4000;
const DEFAULT_WEB_PORT = 5173;
const DEFAULT_POSTGRES_PORT = 5432;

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

function nonEmpty(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Expands `${VAR}` placeholders in an env string if present.
 */
export function expandEnvPlaceholders(value: string, env: RawEnvMap): string {
  return value.replace(/\$\{([A-Z0-9_]+)\}/gi, (_match, key: string) => env[key] ?? '');
}

/**
 * Single source-of-truth resolver for ports and service URLs across api, workers, db, and web.
 * Precedence:
 *   1. Explicit programmatic/CLI overrides (`overrides`)
 *   2. Explicit full URL env vars (`WEB_ORIGIN`, `API_BASE_URL`, `GOOGLE_REDIRECT_URI`, `DATABASE_URL`) if non-empty
 *   3. Auto-derived localhost URLs from `PORT`, `WEB_PORT`, and `POSTGRES_*`
 */
export function resolveServiceUrls(
  env: RawEnvMap = {},
  overrides: ServiceUrlOverrides = {},
): ResolvedServiceUrls {
  const apiPort =
    overrides.apiPort ??
    parsePort(env.PORT ?? env.API_PORT, 'PORT') ??
    DEFAULT_API_PORT;

  const webPort =
    overrides.webPort ??
    parsePort(env.WEB_PORT ?? env.VITE_PORT, 'WEB_PORT') ??
    DEFAULT_WEB_PORT;

  const effectiveEnv: RawEnvMap = {
    ...env,
    PORT: String(apiPort),
    WEB_PORT: String(webPort),
  };

  // If CLI explicitly overrode `apiPort` without `apiBaseUrl`, derive from `apiPort`
  const envApiBaseUrl = nonEmpty(env.API_BASE_URL)
    ? expandEnvPlaceholders(nonEmpty(env.API_BASE_URL)!, effectiveEnv)
    : undefined;
  const apiBaseUrl =
    nonEmpty(overrides.apiBaseUrl) ??
    (overrides.apiPort !== undefined ? `http://localhost:${apiPort}` : envApiBaseUrl) ??
    `http://localhost:${apiPort}`;

  // If CLI explicitly overrode `webPort` without `webOrigin`, derive from `webPort`
  const envWebOrigin = nonEmpty(env.WEB_ORIGIN)
    ? expandEnvPlaceholders(nonEmpty(env.WEB_ORIGIN)!, effectiveEnv)
    : undefined;
  const rawWebOrigin =
    nonEmpty(overrides.webOrigin) ??
    (overrides.webPort !== undefined ? `http://localhost:${webPort}` : envWebOrigin) ??
    `http://localhost:${webPort}`;

  const webOrigins = rawWebOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  const envGoogleRedirect = nonEmpty(env.GOOGLE_REDIRECT_URI)
    ? expandEnvPlaceholders(nonEmpty(env.GOOGLE_REDIRECT_URI)!, effectiveEnv)
    : undefined;
  const googleRedirectUri =
    (overrides.apiPort !== undefined ? undefined : envGoogleRedirect) ??
    `${apiBaseUrl.replace(/\/$/, '')}/api/v1/auth/google/callback`;

  const pgUser = nonEmpty(env.POSTGRES_USER) ?? 'sonrisa';
  const pgPassword = nonEmpty(env.POSTGRES_PASSWORD) ?? 'sonrisa_dev';
  const pgHost = nonEmpty(env.POSTGRES_HOST) ?? 'localhost';
  const pgPort = parsePort(env.POSTGRES_PORT, 'POSTGRES_PORT') ?? DEFAULT_POSTGRES_PORT;
  const pgDb = nonEmpty(env.POSTGRES_DB) ?? 'sonrisa_pulse';

  const envDatabaseUrl = nonEmpty(env.DATABASE_URL)
    ? expandEnvPlaceholders(nonEmpty(env.DATABASE_URL)!, {
        ...effectiveEnv,
        POSTGRES_PORT: String(pgPort),
      })
    : undefined;

  const databaseUrl =
    envDatabaseUrl ??
    `postgres://${encodeURIComponent(pgUser)}:${encodeURIComponent(pgPassword)}@${pgHost}:${pgPort}/${pgDb}`;

  return {
    apiPort,
    webPort,
    apiBaseUrl,
    webOrigins,
    googleRedirectUri,
    databaseUrl,
  };
}
