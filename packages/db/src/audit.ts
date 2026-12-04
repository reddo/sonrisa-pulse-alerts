import type { AuditEntityType, EffectiveUserRole } from '@sonrisa/shared';
import type { DbExecutor } from './client.ts';
import { adminAuditLogs } from './schema.ts';

export interface RecordAuditLogInput {
  actorUserId: string;
  actorRole: EffectiveUserRole;
  workspaceId: string | null;
  entityType: AuditEntityType;
  entityId: string;
  action: string;
  beforeState?: Record<string, unknown> | null;
  afterState?: Record<string, unknown> | null;
}

export async function recordAdminAuditLog(
  db: Pick<DbExecutor, 'insert'>,
  input: RecordAuditLogInput,
): Promise<void> {
  await db.insert(adminAuditLogs).values({
    actorUserId: input.actorUserId,
    actorRole: input.actorRole,
    workspaceId: input.workspaceId,
    entityType: input.entityType,
    entityId: input.entityId,
    action: input.action,
    beforeState: input.beforeState ?? null,
    afterState: input.afterState ?? null,
  });
}
