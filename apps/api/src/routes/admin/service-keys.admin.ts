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
import type { AppDependencies } from '../../context.ts';
import { API_ERROR_CODES, ApiError } from '../../errors/api-error.ts';
import { asyncHandler } from '../../helpers/async-handler.ts';
import { auditAdminMutation } from '../../helpers/audit-admin-mutation.ts';
import { requireParam } from '../../helpers/http-params.ts';
import { parseWithSchema } from '../../helpers/parse-with-schema.ts';
import { requireDb } from '../../helpers/require-db.ts';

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

      const created = await db.transaction(async (tx) => {
        const [inserted] = await tx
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

        await auditAdminMutation(tx, req, {
          workspaceId: targetWorkspaceId,
          entityType: 'service_api_key',
          entityId: inserted!.id,
          action: 'create_service_api_key',
          afterState: inserted,
        });

        return inserted;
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

      const revoked = await db.transaction(async (tx) => {
        const [existing] = await tx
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

        const [row] = await tx
          .update(serviceApiKeys)
          .set({ revokedAt: new Date() })
          .where(eq(serviceApiKeys.id, keyId))
          .returning({
            id: serviceApiKeys.id,
            name: serviceApiKeys.name,
            keyPrefix: serviceApiKeys.keyPrefix,
            revokedAt: serviceApiKeys.revokedAt,
          });

        await auditAdminMutation(tx, req, {
          workspaceId: existing.workspaceId,
          entityType: 'service_api_key',
          entityId: keyId,
          action: 'revoke_service_api_key',
          beforeState: { revokedAt: existing.revokedAt },
          afterState: { revokedAt: row?.revokedAt },
        });

        return row;
      });

      res.json({ serviceKey: revoked });
    }),
  );

  return router;
}
