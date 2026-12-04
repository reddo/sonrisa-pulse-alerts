import express, { type Express } from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { EventCategorySchema } from '@sonrisa/shared';
import { resolveApiRuntimeConfig } from './config.js';

export interface CreateAppOptions {
  webOrigins?: string[];
}

export function createApp(options?: CreateAppOptions): Express {
  const app = express();
  const webOrigins = options?.webOrigins ?? resolveApiRuntimeConfig().webOrigins;

  app.use(
    cors({
      origin: webOrigins.length === 1 ? webOrigins[0] : webOrigins,
      credentials: true,
    }),
  );
  app.use(express.json());
  app.use(cookieParser());

  app.get('/api/v1/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: '@sonrisa/api',
      supportedCategories: EventCategorySchema.options,
      timestamp: new Date().toISOString(),
    });
  });

  return app;
}
