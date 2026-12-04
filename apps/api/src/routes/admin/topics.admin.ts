import { Router } from 'express';
import { z } from 'zod';
import { eq, isNull, or, topics } from '@sonrisa/db';
import { EventCategorySchema } from '@sonrisa/shared';
import type { AppDependencies } from '../../context.ts';
import { API_ERROR_CODES, ApiError } from '../../errors/api-error.ts';
import { asyncHandler } from '../../helpers/async-handler.ts';
import { auditAdminMutation } from '../../helpers/audit-admin-mutation.ts';
import { requireParam } from '../../helpers/http-params.ts';
import { parseWithSchema } from '../../helpers/parse-with-schema.ts';
import { requireDb } from '../../helpers/require-db.ts';

const CreateTopicBodySchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/).max(80),
  label: z.string().trim().min(1).max(120),
  category: EventCategorySchema,
  keywords: z.array(z.string().trim().min(1)).min(1),
  enabled: z.boolean().default(true),
  scope: z.enum(['global', 'workspace']).default('workspace'),
});

export function createTopicsAdminRouter(deps: AppDependencies): Router {
  const router = Router();

  router.get(
    '/topics',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const wsId = req.auth!.activeWorkspace.workspaceId;

      const rows = await db
        .select()
        .from(topics)
        .where(or(isNull(topics.workspaceId), eq(topics.workspaceId, wsId)))
        .orderBy(topics.category, topics.label);

      res.json({ topics: rows });
    }),
  );

  router.post(
    '/topics',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const wsId = req.auth!.activeWorkspace.workspaceId;
      const input = parseWithSchema(CreateTopicBodySchema, req.body);

      if (input.scope === 'global' && !req.auth!.user.isOpsAdmin) {
        throw ApiError.forbidden(
          API_ERROR_CODES.FORBIDDEN_OPS_ADMIN_REQUIRED,
          'Only Ops Admins may create global canonical topics.',
        );
      }

      const targetWorkspaceId = input.scope === 'global' ? null : wsId;

      const created = await db.transaction(async (tx) => {
        const [inserted] = await tx
          .insert(topics)
          .values({
            workspaceId: targetWorkspaceId,
            slug: input.slug,
            label: input.label,
            category: input.category,
            keywords: input.keywords,
            enabled: input.enabled,
          })
          .returning();

        await auditAdminMutation(tx, req, {
          workspaceId: targetWorkspaceId,
          entityType: 'topic',
          entityId: inserted!.id,
          action: 'create_topic',
          afterState: inserted,
        });

        return inserted;
      });

      res.status(201).json({ topic: created });
    }),
  );

  router.delete(
    '/topics/:topicId',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const wsId = req.auth!.activeWorkspace.workspaceId;
      const topicId = requireParam(req, 'topicId');

      await db.transaction(async (tx) => {
        const [existing] = await tx.select().from(topics).where(eq(topics.id, topicId)).limit(1);
        if (!existing) {
          throw ApiError.notFound(API_ERROR_CODES.TOPIC_NOT_FOUND, 'Topic not found.');
        }

        if (existing.workspaceId === null && !req.auth!.user.isOpsAdmin) {
          throw ApiError.forbidden(
            API_ERROR_CODES.FORBIDDEN_OPS_ADMIN_REQUIRED,
            'Only Ops Admins may delete global canonical topics.',
          );
        }

        if (existing.workspaceId !== null && existing.workspaceId !== wsId) {
          throw ApiError.forbidden(
            API_ERROR_CODES.FORBIDDEN,
            'Cross-workspace topic access denied.',
          );
        }

        await tx.delete(topics).where(eq(topics.id, topicId));

        await auditAdminMutation(tx, req, {
          workspaceId: existing.workspaceId,
          entityType: 'topic',
          entityId: topicId,
          action: 'delete_topic',
          beforeState: existing,
        });
      });

      res.json({ ok: true });
    }),
  );

  return router;
}
