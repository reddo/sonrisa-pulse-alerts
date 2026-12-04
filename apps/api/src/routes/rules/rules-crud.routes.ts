import { Router } from 'express';
import { alertRuleDestinations, alertRules, eq } from '@sonrisa/db';
import {
  CreateAlertRuleInputSchema,
  UpdateAlertRuleInputSchema,
} from '@sonrisa/shared';
import type { AppDependencies } from '../../context.js';
import {
  asyncHandler,
  parseWithSchema,
  requireDb,
  requireParam,
} from '../../http/route-helpers.js';
import {
  assertValidWorkspaceDestinations,
  listHydratedWorkspaceRules,
  replaceRuleDestinations,
  requireMutableWorkspaceRule,
} from './rules.service.js';

export function createRulesCrudRouter(deps: AppDependencies): Router {
  const router = Router();

  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const rules = await listHydratedWorkspaceRules(db, req.auth!.activeWorkspace.workspaceId);
      res.json({ rules });
    }),
  );

  router.post(
    '/',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const wsId = req.auth!.activeWorkspace.workspaceId;
      const input = parseWithSchema(CreateAlertRuleInputSchema, req.body);

      await assertValidWorkspaceDestinations(db, wsId, input.destinationIds);

      const [created] = await db
        .insert(alertRules)
        .values({
          workspaceId: wsId,
          createdByUserId: req.auth!.user.id,
          name: input.name,
          enabled: input.enabled,
          category: input.category,
          keywordOrTopic: input.keywordOrTopic,
          entity: input.entity,
          region: input.region,
          threshold: input.threshold,
          cadence: input.cadence,
          latencyOverrideSeconds: input.latencyOverrideSeconds,
          ruleOperatorsExt: input.ruleOperatorsExt ?? {},
        })
        .returning();

      const destinationIds = await replaceRuleDestinations(
        db,
        created!.id,
        input.destinationIds,
      );

      res.status(201).json({
        rule: {
          ...created,
          destinationIds,
          dispatchesCount: 0,
        },
      });
    }),
  );

  router.patch(
    '/:ruleId',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const wsId = req.auth!.activeWorkspace.workspaceId;
      const ruleId = requireParam(req, 'ruleId');
      const input = parseWithSchema(UpdateAlertRuleInputSchema, req.body);

      await requireMutableWorkspaceRule(db, req, ruleId);

      const { destinationIds, ...rulePatch } = input;
      if (destinationIds) {
        await assertValidWorkspaceDestinations(db, wsId, destinationIds);
        await replaceRuleDestinations(db, ruleId, destinationIds);
      }

      const [updated] = await db
        .update(alertRules)
        .set({
          ...rulePatch,
          updatedAt: new Date(),
        })
        .where(eq(alertRules.id, ruleId))
        .returning();

      const currentLinks = await db
        .select()
        .from(alertRuleDestinations)
        .where(eq(alertRuleDestinations.ruleId, ruleId));

      res.json({
        rule: {
          ...updated,
          destinationIds: currentLinks.map((l) => l.destinationId),
        },
      });
    }),
  );

  router.delete(
    '/:ruleId',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const ruleId = requireParam(req, 'ruleId');

      await requireMutableWorkspaceRule(db, req, ruleId);
      await db.delete(alertRules).where(eq(alertRules.id, ruleId));
      res.json({ ok: true });
    }),
  );

  return router;
}

