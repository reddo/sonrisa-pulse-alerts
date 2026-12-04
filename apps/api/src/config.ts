import { parseArgs } from 'node:util';
import { parsePort, resolveServiceUrls } from '@sonrisa/shared';

export interface ApiRuntimeConfig {
  port: number;
  apiBaseUrl: string;
  webOrigins: string[];
  googleRedirectUri: string;
}

/**
 * Resolves API port, base URL, Google OAuth callback URL, and allowed CORS web origins:
 *   1. CLI flags (`--port` / `-p`, `--web-port`, `--web-origin`, `--api-base-url`)
 *   2. Explicit non-empty URL env vars (`WEB_ORIGIN`, `API_BASE_URL`, `GOOGLE_REDIRECT_URI`)
 *   3. Auto-derived localhost URLs from `PORT` and `WEB_PORT`
 */
export function resolveApiRuntimeConfig(
  argv: string[] = [],
  env: NodeJS.ProcessEnv = process.env,
): ApiRuntimeConfig {
  const normalizedArgv = argv.filter((arg) => arg !== '--');

  const { values } = parseArgs({
    args: normalizedArgv,
    strict: false,
    options: {
      port: { type: 'string', short: 'p' },
      'web-port': { type: 'string' },
      'web-origin': { type: 'string' },
      'api-base-url': { type: 'string' },
    },
  });

  const cliPort = typeof values.port === 'string' ? parsePort(values.port, '--port') : undefined;
  const cliWebPort =
    typeof values['web-port'] === 'string' ? parsePort(values['web-port'], '--web-port') : undefined;
  const cliWebOrigin = typeof values['web-origin'] === 'string' ? values['web-origin'] : undefined;
  const cliApiBaseUrl =
    typeof values['api-base-url'] === 'string' ? values['api-base-url'] : undefined;

  const resolved = resolveServiceUrls(env, {
    apiPort: cliPort,
    webPort: cliWebPort,
    webOrigin: cliWebOrigin,
    apiBaseUrl: cliApiBaseUrl,
  });

  return {
    port: resolved.apiPort,
    apiBaseUrl: resolved.apiBaseUrl,
    webOrigins: resolved.webOrigins,
    googleRedirectUri: resolved.googleRedirectUri,
  };
}
