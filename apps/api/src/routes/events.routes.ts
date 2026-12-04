import { Router } from 'express';
import {
  and,
  canonicalEvents,
  dedupGroups,
  desc,
  eq,
  inArray,
  type CanonicalEventRow,
  type SQL,
} from '@sonrisa/db';
import {
  ListCanonicalEventsQuerySchema,
  ListEventGroupsQuerySchema,
} from '@sonrisa/shared';
import type { AppDependencies } from '../context.ts';
import { createRequireAuth } from '../auth/middleware.ts';
import { asyncHandler } from '../helpers/async-handler.ts';
import { parseWithSchema } from '../helpers/parse-with-schema.ts';
import { requireDb } from '../helpers/require-db.ts';

export function createEventsRouter(deps: AppDependencies): Router {
  const router = Router();

  router.use(createRequireAuth(deps));

  // Inspect deduplicated groups with their corroborating canonical events
  router.get(
    '/groups',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const query = parseWithSchema(ListEventGroupsQuerySchema, req.query);
      const conditions: SQL[] = [];

      if (query.category) {
        conditions.push(eq(dedupGroups.category, query.category));
      }
      if (query.confirmationState) {
        conditions.push(eq(dedupGroups.confirmationState, query.confirmationState));
      }
      if (query.severity) {
        conditions.push(eq(dedupGroups.severity, query.severity));
      }

      const groups = await db
        .select()
        .from(dedupGroups)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(dedupGroups.updatedAt))
        .limit(query.limit);

      const groupIds = groups.map((g) => g.id);
      const events =
        groupIds.length > 0
          ? await db
              .select()
              .from(canonicalEvents)
              .where(inArray(canonicalEvents.dedupGroupId, groupIds))
              .orderBy(desc(canonicalEvents.ingestedAt))
          : [];

      const eventsByGroup = new Map<string, CanonicalEventRow[]>();
      for (const ev of events) {
        const list = eventsByGroup.get(ev.dedupGroupId) ?? [];
        list.push(ev);
        eventsByGroup.set(ev.dedupGroupId, list);
      }

      res.json({
        groups: groups.map((g) => ({
          ...g,
          events: eventsByGroup.get(g.id) ?? [],
        })),
      });
    }),
  );

  // List raw normalized canonical events
  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const query = parseWithSchema(ListCanonicalEventsQuerySchema, req.query);
      const conditions: SQL[] = [];

      if (query.category) {
        conditions.push(eq(canonicalEvents.category, query.category));
      }
      if (query.sourceId) {
        conditions.push(eq(canonicalEvents.sourceId, query.sourceId));
      }

      const events = await db
        .select()
        .from(canonicalEvents)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(canonicalEvents.ingestedAt))
        .limit(query.limit);

      res.json({ events });
    }),
  );

  return router;
}
