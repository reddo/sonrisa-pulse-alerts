import express, { type Express } from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { EventCategorySchema } from '@sonrisa/shared';

export function createApp(): Express {
  const app = express();

  app.use(
    cors({
      origin: process.env.WEB_ORIGIN ?? 'http://localhost:5173',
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
