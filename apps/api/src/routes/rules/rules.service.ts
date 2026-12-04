import type { Request } from 'express';
import {
  alertDispatches,
  alertRuleDestinations,
  alertRules,
  and,
  channelDestinations,
  desc,
  eq,
  inArray,
  sql,
  type DbClient,
} from '@sonrisa/db';
import { API_ERROR_CODES, ApiError } from '../../errors/api-error.js';

/**
 * Verifies every destination ID exists inside `workspaceId`; throws `400 INVALID_DESTINATIONS` otherwise.
 */
export async function assertValidWorkspaceDestinations(
  db: DbClient,
  workspaceId: string,
  destinationIds: string[],
): Promise<void> {
  const uniqueIds = Array.from(new Set(destinationIds));
  const validDests = await db
    .select({ id: channelDestinations.id })
    .from(channelDestinations)
    .where(
      and(
        eq(channelDestinations.workspaceId, workspaceId),
        inArray(channelDestinations.id, uniqueIds),
      ),
    );

  if (validDests.length !== uniqueIds.length) {
    throw ApiError.badRequest(
      API_ERROR_CODES.INVALID_DESTINATIONS,
      'One or more destinationIds do not belong to the active workspace.',
    );
  }
}

/**
 * Loads an alert rule in the active workspace and verifies the caller is either
 * the rule creator, a `workspace_admin`, or an `ops_admin`.
 */
export async function requireMutableWorkspaceRule(
  db: DbClient,
  req: Request,
  ruleId: string,
): Promise<typeof alertRules.$inferSelect> {
  const wsId = req.auth!.activeWorkspace.workspaceId;
  const [existing] = await db
    .select()
    .from(alertRules)
    .where(and(eq(alertRules.id, ruleId), eq(alertRules.workspaceId, wsId)))
    .limit(1);

  if (!existing) {
    throw ApiError.notFound(API_ERROR_CODES.RULE_NOT_FOUND, 'Alert rule not found.');
  }

  const canMutate =
    req.auth!.user.isOpsAdmin ||
    req.auth!.activeWorkspace.role === 'workspace_admin' ||
    existing.createdByUserId === req.auth!.user.id;

  if (!canMutate) {
    throw ApiError.forbidden(
      API_ERROR_CODES.FORBIDDEN_NOT_RULE_OWNER,
      'Members may only modify or delete alert rules they created.',
    );
  }

  return existing;
}

/**
 * Replaces the rule-to-destination join rows for a given rule.
 */
export async function replaceRuleDestinations(
  db: DbClient,
  ruleId: string,
  destinationIds: string[],
): Promise<string[]> {
  const uniqueIds = Array.from(new Set(destinationIds));
  await db.delete(alertRuleDestinations).where(eq(alertRuleDestinations.ruleId, ruleId));
  await db.insert(alertRuleDestinations).values(
    uniqueIds.map((destinationId) => ({
      ruleId,
      destinationId,
    })),
  );
  return uniqueIds;
}

/**
 * Lists all workspace alert rules hydrated with `destinationIds` and `dispatchesCount`.
 */
export async function listHydratedWorkspaceRules(db: DbClient, workspaceId: string) {
  const rules = await db
    .select()
    .from(alertRules)
    .where(eq(alertRules.workspaceId, workspaceId))
    .orderBy(desc(alertRules.createdAt));

  const ruleIds = rules.map((r) => r.id);
  const links =
    ruleIds.length > 0
      ? await db
          .select()
          .from(alertRuleDestinations)
          .where(inArray(alertRuleDestinations.ruleId, ruleIds))
      : [];

  const dispatchCounts =
    ruleIds.length > 0
      ? await db
          .select({
            ruleId: alertDispatches.ruleId,
            count: sql<number>`count(*)::int`,
          })
          .from(alertDispatches)
          .where(inArray(alertDispatches.ruleId, ruleIds))
          .groupBy(alertDispatches.ruleId)
      : [];

  const destMap = new Map<string, string[]>();
  for (const link of links) {
    const arr = destMap.get(link.ruleId) ?? [];
    arr.push(link.destinationId);
    destMap.set(link.ruleId, arr);
  }

  const countMap = new Map(dispatchCounts.map((c) => [c.ruleId, c.count]));

  return rules.map((rule) => ({
    ...rule,
    destinationIds: destMap.get(rule.id) ?? [],
    dispatchesCount: countMap.get(rule.id) ?? 0,
  }));
}

