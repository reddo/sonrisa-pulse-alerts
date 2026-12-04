import { Router } from 'express';
import { alertRuleDestinations, alertRules, eq } from '@sonrisa/db';
import {
  CreateAlertRuleInputSchema,
  UpdateAlertRuleInputSchema,
} from '@sonrisa/shared';
import type { AppDependencies } from '../../context.ts';
import { asyncHandler } from '../../helpers/async-handler.ts';
import { requireParam } from '../../helpers/http-params.ts';
import { parseWithSchema } from '../../helpers/parse-with-schema.ts';
import { requireDb } from '../../helpers/require-db.ts';
import {
  assertValidWorkspaceDestinations,
  listHydratedWorkspaceRules,
  replaceRuleDestinations,
  requireMutableWorkspaceRule,
} from './rules.service.ts';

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

      const rulePayload = await db.transaction(async (tx) => {
        await assertValidWorkspaceDestinations(tx, wsId, input.destinationIds);

        const [created] = await tx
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
          tx,
          created!.id,
          input.destinationIds,
        );

        return {
          ...created,
          destinationIds,
          dispatchesCount: 0,
        };
      });

      res.status(201).json({ rule: rulePayload });
    }),
  );

  router.patch(
    '/:ruleId',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const wsId = req.auth!.activeWorkspace.workspaceId;
      const ruleId = requireParam(req, 'ruleId');
      const input = parseWithSchema(UpdateAlertRuleInputSchema, req.body);

      const rulePayload = await db.transaction(async (tx) => {
        await requireMutableWorkspaceRule(tx, req, ruleId);

        const { destinationIds, ...rulePatch } = input;
        if (destinationIds) {
          await assertValidWorkspaceDestinations(tx, wsId, destinationIds);
          await replaceRuleDestinations(tx, ruleId, destinationIds);
        }

        const [updated] = await tx
          .update(alertRules)
          .set({
            ...rulePatch,
            updatedAt: new Date(),
          })
          .where(eq(alertRules.id, ruleId))
          .returning();

        const currentLinks = await tx
          .select()
          .from(alertRuleDestinations)
          .where(eq(alertRuleDestinations.ruleId, ruleId));

        return {
          ...updated,
          destinationIds: currentLinks.map((l) => l.destinationId),
        };
      });

      res.json({ rule: rulePayload });
    }),
  );

  router.delete(
    '/:ruleId',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const ruleId = requireParam(req, 'ruleId');

      await db.transaction(async (tx) => {
        await requireMutableWorkspaceRule(tx, req, ruleId);
        await tx.delete(alertRules).where(eq(alertRules.id, ruleId));
      });

      res.json({ ok: true });
    }),
  );

  return router;
}
