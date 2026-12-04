import { Router } from 'express';
import {
  desc,
  eq,
  generateServiceApiKey,
  isNull,
  or,
  serviceApiKeys,
} from '@sonrisa/db';
import { CreateServiceApiKeyInputSchema } from '@sonrisa/shared';
import type { AppDependencies } from '../../context.js';
import { API_ERROR_CODES, ApiError } from '../../errors/api-error.js';
import {
  asyncHandler,
  auditAdminMutation,
  parseWithSchema,
  requireDb,
  requireParam,
} from '../../http/route-helpers.js';

export function createServiceKeysAdminRouter(deps: AppDependencies): Router {
  const router = Router();

  router.get(
    '/service-keys',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const wsId = req.auth!.activeWorkspace.workspaceId;
      const isOps = req.auth!.user.isOpsAdmin;

      const serviceKeys = await db
        .select({
          id: serviceApiKeys.id,
          name: serviceApiKeys.name,
          keyPrefix: serviceApiKeys.keyPrefix,
          scopes: serviceApiKeys.scopes,
          workspaceId: serviceApiKeys.workspaceId,
          lastUsedAt: serviceApiKeys.lastUsedAt,
          revokedAt: serviceApiKeys.revokedAt,
          createdAt: serviceApiKeys.createdAt,
        })
        .from(serviceApiKeys)
        .where(
          isOps
            ? or(isNull(serviceApiKeys.workspaceId), eq(serviceApiKeys.workspaceId, wsId))
            : eq(serviceApiKeys.workspaceId, wsId),
        )
        .orderBy(desc(serviceApiKeys.createdAt));

      res.json({ serviceKeys });
    }),
  );

  router.post(
    '/service-keys',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const wsId = req.auth!.activeWorkspace.workspaceId;
      const isOps = req.auth!.user.isOpsAdmin;
      const input = parseWithSchema(CreateServiceApiKeyInputSchema, req.body);

      const targetWorkspaceId = isOps ? input.workspaceId : wsId;
      const firstChannelHint = input.scopes[0]?.split(':')[2];
      const { rawKey, keyPrefix, keyHash } = generateServiceApiKey(firstChannelHint);

      const [created] = await db
        .insert(serviceApiKeys)
        .values({
          name: input.name,
          keyPrefix,
          keyHash,
          scopes: input.scopes,
          workspaceId: targetWorkspaceId,
          createdByUserId: req.auth!.user.id,
        })
        .returning({
          id: serviceApiKeys.id,
          name: serviceApiKeys.name,
          keyPrefix: serviceApiKeys.keyPrefix,
          scopes: serviceApiKeys.scopes,
          workspaceId: serviceApiKeys.workspaceId,
          createdAt: serviceApiKeys.createdAt,
        });

      await auditAdminMutation(db, req, {
        workspaceId: targetWorkspaceId,
        entityType: 'service_api_key',
        entityId: created!.id,
        action: 'create_service_api_key',
        afterState: created,
      });

      res.status(201).json({
        serviceKey: created,
        rawKey,
      });
    }),
  );

  router.post(
    '/service-keys/:keyId/revoke',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const wsId = req.auth!.activeWorkspace.workspaceId;
      const isOps = req.auth!.user.isOpsAdmin;
      const keyId = requireParam(req, 'keyId');

      const [existing] = await db
        .select()
        .from(serviceApiKeys)
        .where(eq(serviceApiKeys.id, keyId))
        .limit(1);

      if (!existing) {
        throw ApiError.notFound(
          API_ERROR_CODES.SERVICE_KEY_NOT_FOUND,
          'Service key not found.',
        );
      }

      if (!isOps && existing.workspaceId !== wsId) {
        throw ApiError.forbidden(
          API_ERROR_CODES.FORBIDDEN,
          'Cannot revoke global or other-workspace service keys.',
        );
      }

      const [revoked] = await db
        .update(serviceApiKeys)
        .set({ revokedAt: new Date() })
        .where(eq(serviceApiKeys.id, keyId))
        .returning({
          id: serviceApiKeys.id,
          name: serviceApiKeys.name,
          keyPrefix: serviceApiKeys.keyPrefix,
          revokedAt: serviceApiKeys.revokedAt,
        });

      await auditAdminMutation(db, req, {
        workspaceId: existing.workspaceId,
        entityType: 'service_api_key',
        entityId: keyId,
        action: 'revoke_service_api_key',
        beforeState: { revokedAt: existing.revokedAt },
        afterState: { revokedAt: revoked?.revokedAt },
      });

      res.json({ serviceKey: revoked });
    }),
  );

  return router;
}
