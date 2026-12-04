import { Router } from 'express';
import { z } from 'zod';
import { and, desc, eq, sources, workspaceSourceConfigs, type DbClient } from '@sonrisa/db';
import { CreateSourceInputSchema, UpdateSourceInputSchema } from '@sonrisa/shared';
import type { AppDependencies } from '../../context.js';
import { requireOpsAdmin } from '../../auth/middleware.js';
import { API_ERROR_CODES, ApiError } from '../../errors/api-error.js';
import {
  asyncHandler,
  auditAdminMutation,
  parseWithSchema,
  requireDb,
  requireParam,
} from '../../http/route-helpers.js';

const WorkspaceSourceConfigBodySchema = z.object({
  enabled: z.boolean(),
  configOverrides: z.record(z.string(), z.unknown()).optional(),
});

async function requireGlobalSource(db: DbClient, sourceId: string) {
  const [source] = await db.select().from(sources).where(eq(sources.id, sourceId)).limit(1);
  if (!source) {
    throw ApiError.notFound(API_ERROR_CODES.SOURCE_NOT_FOUND, 'Source not found.');
  }
  return source;
}

export function createSourcesAdminRouter(deps: AppDependencies): Router {
  const router = Router();

  router.get(
    '/sources',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const wsId = req.auth!.activeWorkspace.workspaceId;

      const allSources = await db
        .select()
        .from(sources)
        .orderBy(desc(sources.weight), sources.name);
      const wsConfigs = await db
        .select()
        .from(workspaceSourceConfigs)
        .where(eq(workspaceSourceConfigs.workspaceId, wsId));

      const wsMap = new Map(wsConfigs.map((c) => [c.sourceId, c]));

      res.json({
        sources: allSources.map((s) => {
          const wsCfg = wsMap.get(s.id);
          return {
            ...s,
            workspaceEnabled: wsCfg ? wsCfg.enabled : true,
            workspaceConfigOverrides: wsCfg?.configOverrides ?? {},
          };
        }),
      });
    }),
  );

  router.post(
    '/sources',
    requireOpsAdmin,
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const input = parseWithSchema(CreateSourceInputSchema, req.body);

      const [created] = await db.insert(sources).values(input).returning();

      await auditAdminMutation(db, req, {
        workspaceId: null,
        entityType: 'source',
        entityId: created!.id,
        action: 'create_source',
        afterState: created,
      });

      res.status(201).json({ source: created });
    }),
  );

  router.patch(
    '/sources/:sourceId',
    requireOpsAdmin,
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const sourceId = requireParam(req, 'sourceId');
      const input = parseWithSchema(UpdateSourceInputSchema, req.body);
      const before = await requireGlobalSource(db, sourceId);

      const [updated] = await db
        .update(sources)
        .set({ ...input, updatedAt: new Date() })
        .where(eq(sources.id, sourceId))
        .returning();

      await auditAdminMutation(db, req, {
        workspaceId: null,
        entityType: 'source',
        entityId: sourceId,
        action: 'update_source',
        beforeState: before,
        afterState: updated,
      });

      res.json({ source: updated });
    }),
  );

  router.put(
    '/sources/:sourceId/workspace-config',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const wsId = req.auth!.activeWorkspace.workspaceId;
      const sourceId = requireParam(req, 'sourceId');
      const input = parseWithSchema(WorkspaceSourceConfigBodySchema, req.body);

      await requireGlobalSource(db, sourceId);

      const [before] = await db
        .select()
        .from(workspaceSourceConfigs)
        .where(
          and(
            eq(workspaceSourceConfigs.workspaceId, wsId),
            eq(workspaceSourceConfigs.sourceId, sourceId),
          ),
        )
        .limit(1);

      const [updated] = before
        ? await db
            .update(workspaceSourceConfigs)
            .set({
              enabled: input.enabled,
              ...(input.configOverrides !== undefined
                ? { configOverrides: input.configOverrides }
                : {}),
              updatedAt: new Date(),
            })
            .where(eq(workspaceSourceConfigs.id, before.id))
            .returning()
        : await db
            .insert(workspaceSourceConfigs)
            .values({
              workspaceId: wsId,
              sourceId,
              enabled: input.enabled,
              configOverrides: input.configOverrides ?? {},
            })
            .returning();

      await auditAdminMutation(db, req, {
        workspaceId: wsId,
        entityType: 'workspace_source_config',
        entityId: updated!.id,
        action: input.enabled ? 'enable_workspace_source' : 'disable_workspace_source',
        beforeState: before ?? null,
        afterState: updated,
      });

      res.json({ workspaceSourceConfig: updated });
    }),
  );

  return router;
}
