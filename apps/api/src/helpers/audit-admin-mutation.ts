import type { Request } from 'express';
import { recordAdminAuditLog, type DbExecutor } from '@sonrisa/db';
import type { AuditEntityType } from '@sonrisa/shared';
import { getEffectiveActorRole } from '../auth/middleware.ts';

/**
 * Records an immutable `admin_audit_logs` entry inside `db` or `tx` for any admin mutation
 * using the authenticated actor and effective role on `req`.
 */
export async function auditAdminMutation(
  executor: DbExecutor,
  req: Request,
  entry: {
    workspaceId: string | null;
    entityType: AuditEntityType;
    entityId: string;
    action: string;
    beforeState?: unknown;
    afterState?: unknown;
  },
): Promise<void> {
  await recordAdminAuditLog(executor, {
    actorUserId: req.auth!.user.id,
    actorRole: getEffectiveActorRole(req),
    workspaceId: entry.workspaceId,
    entityType: entry.entityType,
    entityId: entry.entityId,
    action: entry.action,
    beforeState: (entry.beforeState as Record<string, unknown> | null) ?? null,
    afterState: (entry.afterState as Record<string, unknown> | null) ?? null,
  });
}
