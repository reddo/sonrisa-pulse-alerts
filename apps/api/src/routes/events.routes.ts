import { Router } from 'express';
import {
  and,
  canonicalEvents,
  dedupGroups,
  desc,
  eq,
  inArray,
  type SQL,
} from '@sonrisa/db';
import {
  ConfirmationStateSchema,
  EventCategorySchema,
  SeveritySchema,
} from '@sonrisa/shared';
import type { AppDependencies } from '../context.js';
import { createRequireAuth } from '../auth/middleware.js';
import {
  asyncHandler,
  parsePaginationLimit,
  requireDb,
} from '../http/route-helpers.js';

export function createEventsRouter(deps: AppDependencies): Router {
  const router = Router();

  router.use(createRequireAuth(deps));

  // Inspect deduplicated groups with their corroborating canonical events
  router.get(
    '/groups',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const limit = parsePaginationLimit(req.query.limit, 40, 100);
      const conditions: SQL[] = [];

      const catParsed = EventCategorySchema.safeParse(req.query.category);
      if (catParsed.success) {
        conditions.push(eq(dedupGroups.category, catParsed.data));
      }

      const stateParsed = ConfirmationStateSchema.safeParse(req.query.confirmationState);
      if (stateParsed.success) {
        conditions.push(eq(dedupGroups.confirmationState, stateParsed.data));
      }

      const sevParsed = SeveritySchema.safeParse(req.query.severity);
      if (sevParsed.success) {
        conditions.push(eq(dedupGroups.severity, sevParsed.data));
      }

      const groups = await db
        .select()
        .from(dedupGroups)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(dedupGroups.updatedAt))
        .limit(limit);

      const groupIds = groups.map((g) => g.id);
      const events =
        groupIds.length > 0
          ? await db
              .select()
              .from(canonicalEvents)
              .where(inArray(canonicalEvents.dedupGroupId, groupIds))
              .orderBy(desc(canonicalEvents.ingestedAt))
          : [];

      const eventsByGroup = new Map<string, Array<typeof canonicalEvents.$inferSelect>>();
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
      const limit = parsePaginationLimit(req.query.limit, 50, 200);
      const conditions: SQL[] = [];

      const catParsed = EventCategorySchema.safeParse(req.query.category);
      if (catParsed.success) {
        conditions.push(eq(canonicalEvents.category, catParsed.data));
      }

      if (typeof req.query.sourceId === 'string' && req.query.sourceId.trim()) {
        conditions.push(eq(canonicalEvents.sourceId, req.query.sourceId.trim()));
      }

      const events = await db
        .select()
        .from(canonicalEvents)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(canonicalEvents.ingestedAt))
        .limit(limit);

      res.json({ events });
    }),
  );

  return router;
}
