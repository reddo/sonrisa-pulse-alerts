import { Router } from 'express';
import { z } from 'zod';
import { and, eq, users, workspaceMembers, type DbExecutor } from '@sonrisa/db';
import {
  PreProvisionMemberInputSchema,
  WorkspaceRoleSchema,
} from '@sonrisa/shared';
import type { AppDependencies } from '../../context.ts';
import { API_ERROR_CODES, ApiError } from '../../errors/api-error.ts';
import { asyncHandler } from '../../helpers/async-handler.ts';
import { auditAdminMutation } from '../../helpers/audit-admin-mutation.ts';
import { requireParam } from '../../helpers/http-params.ts';
import { parseWithSchema } from '../../helpers/parse-with-schema.ts';
import { requireDb } from '../../helpers/require-db.ts';

const UpdateMemberRoleBodySchema = z.object({
  role: WorkspaceRoleSchema,
});

async function requireWorkspaceMember(
  executor: DbExecutor,
  workspaceId: string,
  memberId: string,
) {
  const [member] = await executor
    .select()
    .from(workspaceMembers)
    .where(
      and(eq(workspaceMembers.id, memberId), eq(workspaceMembers.workspaceId, workspaceId)),
    )
    .limit(1);

  if (!member) {
    throw ApiError.notFound(API_ERROR_CODES.MEMBER_NOT_FOUND, 'Member not found.');
  }
  return member;
}

export function createMembersAdminRouter(deps: AppDependencies): Router {
  const router = Router();

  router.get(
    '/members',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const wsId = req.auth!.activeWorkspace.workspaceId;

      const members = await db
        .select({
          id: workspaceMembers.id,
          workspaceId: workspaceMembers.workspaceId,
          email: workspaceMembers.email,
          role: workspaceMembers.role,
          userId: workspaceMembers.userId,
          userName: users.name,
          lastLoginAt: users.lastLoginAt,
          isOpsAdmin: users.isOpsAdmin,
          createdAt: workspaceMembers.createdAt,
        })
        .from(workspaceMembers)
        .leftJoin(users, eq(workspaceMembers.userId, users.id))
        .where(eq(workspaceMembers.workspaceId, wsId))
        .orderBy(workspaceMembers.email);

      res.json({ members });
    }),
  );

  router.post(
    '/members',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const wsId = req.auth!.activeWorkspace.workspaceId;
      const input = parseWithSchema(PreProvisionMemberInputSchema, req.body);

      const created = await db.transaction(async (tx) => {
        const [existingUser] = await tx
          .select({ id: users.id })
          .from(users)
          .where(eq(users.email, input.email))
          .limit(1);

        const [inserted] = await tx
          .insert(workspaceMembers)
          .values({
            workspaceId: wsId,
            email: input.email,
            userId: existingUser?.id ?? null,
            role: input.role,
            createdByUserId: req.auth!.user.id,
          })
          .onConflictDoNothing()
          .returning();

        if (!inserted) {
          throw ApiError.conflict(
            API_ERROR_CODES.MEMBER_ALREADY_PROVISIONED,
            `"${input.email}" is already a member of this workspace.`,
          );
        }

        await auditAdminMutation(tx, req, {
          workspaceId: wsId,
          entityType: 'workspace_member',
          entityId: inserted.id,
          action: 'pre_provision_member',
          afterState: inserted,
        });

        return inserted;
      });

      res.status(201).json({ member: created });
    }),
  );

  router.patch(
    '/members/:memberId',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const wsId = req.auth!.activeWorkspace.workspaceId;
      const memberId = requireParam(req, 'memberId');
      const input = parseWithSchema(UpdateMemberRoleBodySchema, req.body);

      const updated = await db.transaction(async (tx) => {
        const before = await requireWorkspaceMember(tx, wsId, memberId);

        const [row] = await tx
          .update(workspaceMembers)
          .set({ role: input.role })
          .where(eq(workspaceMembers.id, memberId))
          .returning();

        await auditAdminMutation(tx, req, {
          workspaceId: wsId,
          entityType: 'workspace_member',
          entityId: memberId,
          action: 'update_member_role',
          beforeState: before,
          afterState: row,
        });

        return row;
      });

      res.json({ member: updated });
    }),
  );

  router.delete(
    '/members/:memberId',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const wsId = req.auth!.activeWorkspace.workspaceId;
      const memberId = requireParam(req, 'memberId');

      await db.transaction(async (tx) => {
        const before = await requireWorkspaceMember(tx, wsId, memberId);
        await tx.delete(workspaceMembers).where(eq(workspaceMembers.id, memberId));

        await auditAdminMutation(tx, req, {
          workspaceId: wsId,
          entityType: 'workspace_member',
          entityId: memberId,
          action: 'remove_member',
          beforeState: before,
        });
      });

      res.json({ ok: true });
    }),
  );

  return router;
}
