export interface RawEnvMap {
  [key: string]: string | undefined;
}

/**
 * Canonical runtime environment identifiers (no magic 'production' / 'development' strings)
 */
export const NODE_ENVIRONMENTS = {
  DEVELOPMENT: 'development',
  TEST: 'test',
  PRODUCTION: 'production',
} as const;

export type NodeEnvironment = (typeof NODE_ENVIRONMENTS)[keyof typeof NODE_ENVIRONMENTS];

/**
 * Canonical environment variable key constants shared across packages and apps
 */
export const ENV_KEYS = {
  NODE_ENV: 'NODE_ENV',
  PORT: 'PORT',
  API_PORT: 'API_PORT',
  WEB_PORT: 'WEB_PORT',
  VITE_PORT: 'VITE_PORT',
  WEB_ORIGIN: 'WEB_ORIGIN',
  API_BASE_URL: 'API_BASE_URL',
  VITE_API_BASE_URL: 'VITE_API_BASE_URL',

  POSTGRES_HOST: 'POSTGRES_HOST',
  POSTGRES_PORT: 'POSTGRES_PORT',
  POSTGRES_USER: 'POSTGRES_USER',
  POSTGRES_PASSWORD: 'POSTGRES_PASSWORD',
  POSTGRES_DB: 'POSTGRES_DB',
  DATABASE_URL: 'DATABASE_URL',

  BOOTSTRAP_WORKSPACE_NAME: 'BOOTSTRAP_WORKSPACE_NAME',
  BOOTSTRAP_WORKSPACE_SLUG: 'BOOTSTRAP_WORKSPACE_SLUG',
  BOOTSTRAP_OPS_ADMIN_EMAILS: 'BOOTSTRAP_OPS_ADMIN_EMAILS',

  SESSION_SECRET: 'SESSION_SECRET',
  SESSION_COOKIE_NAME: 'SESSION_COOKIE_NAME',
  GOOGLE_CLIENT_ID: 'GOOGLE_CLIENT_ID',
  GOOGLE_CLIENT_SECRET: 'GOOGLE_CLIENT_SECRET',
  GOOGLE_REDIRECT_URI: 'GOOGLE_REDIRECT_URI',
  AUTH_DEV_BYPASS: 'AUTH_DEV_BYPASS',

  POLLING_USER_AGENT: 'POLLING_USER_AGENT',
  POLLING_HTTP_TIMEOUT_MS: 'POLLING_HTTP_TIMEOUT_MS',
  NEWSDATA_API_KEY: 'NEWSDATA_API_KEY',

  EMAIL_INTEGRATION_API_KEY: 'EMAIL_INTEGRATION_API_KEY',
  SLACK_INTEGRATION_API_KEY: 'SLACK_INTEGRATION_API_KEY',
  CONSUMER_POLL_INTERVAL_MS: 'CONSUMER_POLL_INTERVAL_MS',
  RESEND_API_KEY: 'RESEND_API_KEY',
  EMAIL_FROM_ADDRESS: 'EMAIL_FROM_ADDRESS',
  SLACK_BOT_TOKEN: 'SLACK_BOT_TOKEN',
} as const;

export type EnvKey = (typeof ENV_KEYS)[keyof typeof ENV_KEYS];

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
const DEFAULT_SESSION_COOKIE_NAME = 'sonrisa_session';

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
 * Utility class encapsulating environment mode checks (`isProduction()`, `isDevelopment()`,
 * `isTest()`), typed variable lookups via `ENV_KEYS`, and service URL resolution.
 */
export class RuntimeEnv {
  private readonly raw: RawEnvMap;

  constructor(raw: RawEnvMap = {}) {
    this.raw = raw;
  }

  static from(raw?: RawEnvMap): RuntimeEnv {
    return new RuntimeEnv(raw ?? {});
  }

  get rawEnv(): RawEnvMap {
    return this.raw;
  }

  get nodeEnv(): NodeEnvironment {
    const val = nonEmpty(this.raw[ENV_KEYS.NODE_ENV])?.toLowerCase();
    if (val === NODE_ENVIRONMENTS.PRODUCTION) return NODE_ENVIRONMENTS.PRODUCTION;
    if (val === NODE_ENVIRONMENTS.TEST) return NODE_ENVIRONMENTS.TEST;
    return NODE_ENVIRONMENTS.DEVELOPMENT;
  }

  isProduction(): boolean {
    return this.nodeEnv === NODE_ENVIRONMENTS.PRODUCTION;
  }

  isDevelopment(): boolean {
    return this.nodeEnv === NODE_ENVIRONMENTS.DEVELOPMENT;
  }

  isTest(): boolean {
    return this.nodeEnv === NODE_ENVIRONMENTS.TEST;
  }

  getString(key: EnvKey): string | undefined {
    return nonEmpty(this.raw[key]);
  }

  getStringOrDefault(key: EnvKey, fallback: string): string {
    return nonEmpty(this.raw[key]) ?? fallback;
  }

  getBoolean(key: EnvKey, fallback = false): boolean {
    const val = nonEmpty(this.raw[key])?.toLowerCase();
    if (val === undefined) return fallback;
    return val === 'true' || val === '1';
  }

  getNumber(key: EnvKey, fallback: number): number {
    const val = nonEmpty(this.raw[key]);
    if (val === undefined) return fallback;
    const parsed = Number(val);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  getSessionCookieName(): string {
    return this.getStringOrDefault(ENV_KEYS.SESSION_COOKIE_NAME, DEFAULT_SESSION_COOKIE_NAME);
  }

  /**
   * Opt-in local dev / E2E auth bypass — hard-blocked whenever running in production.
   */
  isDevAuthBypassAllowed(): boolean {
    if (this.isProduction()) {
      return false;
    }
    return this.getBoolean(ENV_KEYS.AUTH_DEV_BYPASS, false);
  }

  isGoogleOAuthConfigured(): boolean {
    return Boolean(
      this.getString(ENV_KEYS.GOOGLE_CLIENT_ID) &&
        this.getString(ENV_KEYS.GOOGLE_CLIENT_SECRET),
    );
  }

  resolveUrls(overrides: ServiceUrlOverrides = {}): ResolvedServiceUrls {
    const apiPort =
      overrides.apiPort ??
      parsePort(
        this.getString(ENV_KEYS.PORT) ?? this.getString(ENV_KEYS.API_PORT),
        ENV_KEYS.PORT,
      ) ??
      DEFAULT_API_PORT;

    const webPort =
      overrides.webPort ??
      parsePort(
        this.getString(ENV_KEYS.WEB_PORT) ?? this.getString(ENV_KEYS.VITE_PORT),
        ENV_KEYS.WEB_PORT,
      ) ??
      DEFAULT_WEB_PORT;

    const effectiveEnv: RawEnvMap = {
      ...this.raw,
      [ENV_KEYS.PORT]: String(apiPort),
      [ENV_KEYS.WEB_PORT]: String(webPort),
    };

    const rawApiBase = this.getString(ENV_KEYS.API_BASE_URL);
    const envApiBaseUrl = rawApiBase
      ? expandEnvPlaceholders(rawApiBase, effectiveEnv)
      : undefined;
    const apiBaseUrl =
      nonEmpty(overrides.apiBaseUrl) ??
      (overrides.apiPort !== undefined ? `http://localhost:${apiPort}` : envApiBaseUrl) ??
      `http://localhost:${apiPort}`;

    const rawWebOriginEnv = this.getString(ENV_KEYS.WEB_ORIGIN);
    const envWebOrigin = rawWebOriginEnv
      ? expandEnvPlaceholders(rawWebOriginEnv, effectiveEnv)
      : undefined;
    const rawWebOrigin =
      nonEmpty(overrides.webOrigin) ??
      (overrides.webPort !== undefined ? `http://localhost:${webPort}` : envWebOrigin) ??
      `http://localhost:${webPort}`;

    const webOrigins = rawWebOrigin
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean);

    const rawGoogleRedirect = this.getString(ENV_KEYS.GOOGLE_REDIRECT_URI);
    const envGoogleRedirect = rawGoogleRedirect
      ? expandEnvPlaceholders(rawGoogleRedirect, effectiveEnv)
      : undefined;
    const googleRedirectUri =
      (overrides.apiPort !== undefined ? undefined : envGoogleRedirect) ??
      `${apiBaseUrl.replace(/\/$/, '')}/api/v1/auth/google/callback`;

    const pgUser = this.getStringOrDefault(ENV_KEYS.POSTGRES_USER, 'sonrisa');
    const pgPassword = this.getStringOrDefault(ENV_KEYS.POSTGRES_PASSWORD, 'sonrisa_dev');
    const pgHost = this.getStringOrDefault(ENV_KEYS.POSTGRES_HOST, 'localhost');
    const pgPort =
      parsePort(this.getString(ENV_KEYS.POSTGRES_PORT), ENV_KEYS.POSTGRES_PORT) ??
      DEFAULT_POSTGRES_PORT;
    const pgDb = this.getStringOrDefault(ENV_KEYS.POSTGRES_DB, 'sonrisa_pulse');

    const rawDbUrl = this.getString(ENV_KEYS.DATABASE_URL);
    const envDatabaseUrl = rawDbUrl
      ? expandEnvPlaceholders(rawDbUrl, {
          ...effectiveEnv,
          [ENV_KEYS.POSTGRES_PORT]: String(pgPort),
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
}

export function resolveServiceUrls(
  env: RawEnvMap = {},
  overrides: ServiceUrlOverrides = {},
): ResolvedServiceUrls {
  return RuntimeEnv.from(env).resolveUrls(overrides);
}
