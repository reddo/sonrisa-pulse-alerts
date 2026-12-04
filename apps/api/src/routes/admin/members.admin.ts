import { Router } from 'express';
import { z } from 'zod';
import { and, eq, users, workspaceMembers, type DbClient } from '@sonrisa/db';
import {
  PreProvisionMemberInputSchema,
  WorkspaceRoleSchema,
} from '@sonrisa/shared';
import type { AppDependencies } from '../../context.js';
import { API_ERROR_CODES, ApiError } from '../../errors/api-error.js';
import {
  asyncHandler,
  auditAdminMutation,
  parseWithSchema,
  requireDb,
  requireParam,
} from '../../http/route-helpers.js';

const UpdateMemberRoleBodySchema = z.object({
  role: WorkspaceRoleSchema,
});

async function requireWorkspaceMember(
  db: DbClient,
  workspaceId: string,
  memberId: string,
) {
  const [member] = await db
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

      const [existingUser] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, input.email))
        .limit(1);

      const [created] = await db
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

      if (!created) {
        throw ApiError.conflict(
          API_ERROR_CODES.MEMBER_ALREADY_PROVISIONED,
          `"${input.email}" is already a member of this workspace.`,
        );
      }

      await auditAdminMutation(db, req, {
        workspaceId: wsId,
        entityType: 'workspace_member',
        entityId: created.id,
        action: 'pre_provision_member',
        afterState: created,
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

      const before = await requireWorkspaceMember(db, wsId, memberId);

      const [updated] = await db
        .update(workspaceMembers)
        .set({ role: input.role })
        .where(eq(workspaceMembers.id, memberId))
        .returning();

      await auditAdminMutation(db, req, {
        workspaceId: wsId,
        entityType: 'workspace_member',
        entityId: memberId,
        action: 'update_member_role',
        beforeState: before,
        afterState: updated,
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
      const before = await requireWorkspaceMember(db, wsId, memberId);

      await db.delete(workspaceMembers).where(eq(workspaceMembers.id, memberId));

      await auditAdminMutation(db, req, {
        workspaceId: wsId,
        entityType: 'workspace_member',
        entityId: memberId,
        action: 'remove_member',
        beforeState: before,
      });

      res.json({ ok: true });
    }),
  );

  return router;
}
