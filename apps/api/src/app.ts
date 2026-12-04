import express, { type Express } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import type { DbClient, DbPool } from '@sonrisa/db';
import { EventCategorySchema, RuntimeEnv } from '@sonrisa/shared';
import { resolveApiRuntimeConfig, type ApiRuntimeConfig } from './config.ts';
import type { AppDependencies, VerifiedGoogleIdentity } from './context.ts';
import { createCookieManager } from './auth/cookies.ts';
import { createApiErrorHandler } from './errors/error-handler.ts';
import { createRequestLogger } from './middleware/request-logger.ts';
import { createAuthRouter } from './auth/auth.routes.ts';
import { createRulesRouter } from './routes/rules.routes.ts';
import { createEventsRouter } from './routes/events.routes.ts';
import { createClicksRouter } from './routes/clicks.routes.ts';
import { createAdminRouter } from './routes/admin.routes.ts';
import { createIntegrationsRouter } from './integrations/integrations.routes.ts';

export interface CreateAppOptions {
  db?: DbClient;
  pool?: DbPool;
  env?: NodeJS.ProcessEnv;
  runtimeEnv?: RuntimeEnv;
  runtimeConfig?: ApiRuntimeConfig;
  webOrigins?: string[];
  enableRateLimit?: boolean;
  isShuttingDown?: () => boolean;
  verifyGoogleAuthorizationCode?: (
    code: string,
    redirectUri: string,
  ) => Promise<VerifiedGoogleIdentity>;
}

export function createApp(options?: CreateAppOptions): Express {
  const app = express();
  const rawEnv = options?.env ?? process.env;
  const runtimeEnv = options?.runtimeEnv ?? RuntimeEnv.from(rawEnv);
  const cookies = createCookieManager(runtimeEnv);
  const errorHandler = createApiErrorHandler(runtimeEnv);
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
    isShuttingDown: options?.isShuttingDown,
    verifyGoogleAuthorizationCode: options?.verifyGoogleAuthorizationCode,
  };

  // Security headers & CORS
  app.use(helmet());
  app.use(
    cors({
      origin: webOrigins.length === 1 ? webOrigins[0] : webOrigins,
      credentials: true,
    }),
  );

  // Body & cookie parsing
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  // Request telemetry logging
  app.use(createRequestLogger(runtimeEnv));

  // Rate limiting (enabled automatically outside test mode unless explicitly toggled)
  const shouldRateLimit = options?.enableRateLimit ?? !runtimeEnv.isTest();
  if (shouldRateLimit) {
    app.use(
      '/api',
      rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 300,
        standardHeaders: 'draft-7',
        legacyHeaders: false,
      }),
    );
  }

  app.get('/api/v1/health', (_req, res) => {
    if (deps.isShuttingDown?.()) {
      res.status(503).json({
        status: 'shutting_down',
        ready: false,
        service: '@sonrisa/api',
        timestamp: new Date().toISOString(),
      });
      return;
    }

    res.json({
      status: 'ok',
      ready: true,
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

  // Centralized 404 & error normalization via `createApiErrorHandler`
  app.use('/api', errorHandler.notFound);
  app.use(errorHandler.handle);

  return app;
}
