import { Router } from 'express';
import { z } from 'zod';
import { ingestAndEvaluateEvent } from '@sonrisa/db';
import {
  EventCategorySchema,
  GeoCoordinatesSchema,
  SeveritySchema,
} from '@sonrisa/shared';
import type { AppDependencies } from '../../context.ts';
import { asyncHandler } from '../../helpers/async-handler.ts';
import { parseWithSchema } from '../../helpers/parse-with-schema.ts';
import { requireDb } from '../../helpers/require-db.ts';

const InjectTestEventBodySchema = z.object({
  sourceId: z.uuid(),
  sourceUrl: z.url().default('https://example.org/events/synthetic-1'),
  title: z.string().trim().min(1).max(240),
  summary: z.string().max(1000).optional(),
  category: EventCategorySchema.optional(),
  topics: z.array(z.string().trim().min(1)).default([]),
  entities: z.array(z.string().trim().min(1)).default([]),
  metrics: z.record(z.string(), z.number()).default({}),
  region: z.string().trim().min(1).nullable().default(null),
  geo: GeoCoordinatesSchema.nullable().default(null),
  severity: SeveritySchema.optional(),
  fingerprintOverride: z.string().trim().min(1).optional(),
});

export function createSimulatorAdminRouter(deps: AppDependencies): Router {
  const router = Router();

  router.post(
    '/test-events',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const draft = parseWithSchema(InjectTestEventBodySchema, req.body);

      const outcome = await ingestAndEvaluateEvent(db, draft, {
        apiBaseUrl: deps.runtimeConfig.apiBaseUrl,
      });

      res.status(201).json(outcome);
    }),
  );

  return router;
}
