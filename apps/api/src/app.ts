import express, { type Express } from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import type { DbClient, DbPool } from '@sonrisa/db';
import { EventCategorySchema, RuntimeEnv } from '@sonrisa/shared';
import { resolveApiRuntimeConfig, type ApiRuntimeConfig } from './config.js';
import type { AppDependencies, VerifiedGoogleIdentity } from './context.js';
import { CookieManager } from './auth/cookies.js';
import { ApiErrorHandler } from './errors/error-handler.js';
import { createAuthRouter } from './auth/auth.routes.js';
import { createRulesRouter } from './routes/rules.routes.js';
import { createEventsRouter } from './routes/events.routes.js';
import { createClicksRouter } from './routes/clicks.routes.js';
import { createAdminRouter } from './routes/admin.routes.js';
import { createIntegrationsRouter } from './integrations/integrations.routes.js';

export interface CreateAppOptions {
  db?: DbClient;
  pool?: DbPool;
  env?: NodeJS.ProcessEnv;
  runtimeEnv?: RuntimeEnv;
  runtimeConfig?: ApiRuntimeConfig;
  webOrigins?: string[];
  verifyGoogleAuthorizationCode?: (
    code: string,
    redirectUri: string,
  ) => Promise<VerifiedGoogleIdentity>;
}

export function createApp(options?: CreateAppOptions): Express {
  const app = express();
  const rawEnv = options?.env ?? process.env;
  const runtimeEnv = options?.runtimeEnv ?? RuntimeEnv.from(rawEnv);
  const cookies = new CookieManager(runtimeEnv);
  const errorHandler = new ApiErrorHandler(runtimeEnv);
  const resolvedRuntime = options?.runtimeConfig ?? resolveApiRuntimeConfig([], rawEnv);
  const webOrigins = options?.webOrigins ?? resolvedRuntime.webOrigins;

  const deps: AppDependencies = {
    db: options?.db,
    pool: options?.pool,
    runtimeEnv,
    cookies,
    runtimeConfig: {
      ...resolvedRuntime,
      webOrigins,
    },
    verifyGoogleAuthorizationCode: options?.verifyGoogleAuthorizationCode,
  };

  app.use(
    cors({
      origin: webOrigins.length === 1 ? webOrigins[0] : webOrigins,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.get('/api/v1/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: '@sonrisa/api',
      environment: runtimeEnv.nodeEnv,
      supportedCategories: EventCategorySchema.options,
      timestamp: new Date().toISOString(),
    });
  });

  // Mount separated User/Admin OAuth plane, Public Click Tracking, and Scoped Integration plane
  app.use('/api/v1/auth', createAuthRouter(deps));
  app.use('/api/v1/rules', createRulesRouter(deps));
  app.use('/api/v1/events', createEventsRouter(deps));
  app.use('/api/v1/alerts/clicks', createClicksRouter(deps));
  app.use('/api/v1/admin', createAdminRouter(deps));
  app.use('/api/v1/integrations', createIntegrationsRouter(deps));

  // Centralized 404 & error normalization via `ApiErrorHandler`
  app.use('/api', errorHandler.notFound);
  app.use(errorHandler.handle);

  return app;
}
