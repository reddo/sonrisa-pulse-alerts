import { Router } from 'express';
import { z } from 'zod';
import { and, channelDestinations, desc, eq, type DbExecutor } from '@sonrisa/db';
import {
  ChannelTypeSchema,
  EmailDestinationConfigSchema,
  SlackDestinationConfigSchema,
} from '@sonrisa/shared';
import type { AppDependencies } from '../../context.ts';
import { API_ERROR_CODES, ApiError } from '../../errors/api-error.ts';
import { asyncHandler } from '../../helpers/async-handler.ts';
import { auditAdminMutation } from '../../helpers/audit-admin-mutation.ts';
import { requireParam } from '../../helpers/http-params.ts';
import { parseWithSchema } from '../../helpers/parse-with-schema.ts';
import { requireDb } from '../../helpers/require-db.ts';

const CreateChannelDestinationBodySchema = z.object({
  channelType: ChannelTypeSchema,
  label: z.string().trim().min(1).max(120),
  enabled: z.boolean().default(true),
  config: z.record(z.string(), z.unknown()),
});

const UpdateChannelDestinationBodySchema = z.object({
  label: z.string().trim().min(1).max(120).optional(),
  enabled: z.boolean().optional(),
  config: z.record(z.string(), z.unknown()).optional(),
  clearFailure: z.boolean().optional(),
});

function validateBuiltInChannelConfig(channelType: string, config: Record<string, unknown>): void {
  if (channelType === 'email') {
    parseWithSchema(EmailDestinationConfigSchema, config, API_ERROR_CODES.INVALID_EMAIL_CONFIG);
  } else if (channelType === 'slack') {
    parseWithSchema(SlackDestinationConfigSchema, config, API_ERROR_CODES.INVALID_SLACK_CONFIG);
  }
}

async function requireWorkspaceChannel(
  executor: DbExecutor,
  workspaceId: string,
  channelId: string,
) {
  const [channel] = await executor
    .select()
    .from(channelDestinations)
    .where(
      and(eq(channelDestinations.id, channelId), eq(channelDestinations.workspaceId, workspaceId)),
    )
    .limit(1);

  if (!channel) {
    throw ApiError.notFound(API_ERROR_CODES.CHANNEL_NOT_FOUND, 'Destination not found.');
  }
  return channel;
}

export function createChannelsAdminRouter(deps: AppDependencies): Router {
  const router = Router();

  router.get(
    '/channels',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const wsId = req.auth!.activeWorkspace.workspaceId;
      const channels = await db
        .select()
        .from(channelDestinations)
        .where(eq(channelDestinations.workspaceId, wsId))
        .orderBy(desc(channelDestinations.createdAt));

      res.json({ channels });
    }),
  );

  router.post(
    '/channels',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const wsId = req.auth!.activeWorkspace.workspaceId;
      const input = parseWithSchema(CreateChannelDestinationBodySchema, req.body);

      validateBuiltInChannelConfig(input.channelType, input.config);

      const created = await db.transaction(async (tx) => {
        const [inserted] = await tx
          .insert(channelDestinations)
          .values({
            workspaceId: wsId,
            channelType: input.channelType,
            label: input.label,
            enabled: input.enabled,
            config: input.config,
          })
          .returning();

        await auditAdminMutation(tx, req, {
          workspaceId: wsId,
          entityType: 'channel_destination',
          entityId: inserted!.id,
          action: 'create_channel_destination',
          afterState: inserted,
        });

        return inserted;
      });

      res.status(201).json({ channel: created });
    }),
  );

  router.patch(
    '/channels/:channelId',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const wsId = req.auth!.activeWorkspace.workspaceId;
      const channelId = requireParam(req, 'channelId');
      const input = parseWithSchema(UpdateChannelDestinationBodySchema, req.body);

      const updated = await db.transaction(async (tx) => {
        const before = await requireWorkspaceChannel(tx, wsId, channelId);
        if (input.config) {
          validateBuiltInChannelConfig(before.channelType, input.config);
        }

        const [row] = await tx
          .update(channelDestinations)
          .set({
            ...(input.label !== undefined ? { label: input.label } : {}),
            ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
            ...(input.config !== undefined ? { config: input.config } : {}),
            ...(input.clearFailure ? { failureReason: null } : {}),
            updatedAt: new Date(),
          })
          .where(eq(channelDestinations.id, channelId))
          .returning();

        await auditAdminMutation(tx, req, {
          workspaceId: wsId,
          entityType: 'channel_destination',
          entityId: channelId,
          action: 'update_channel_destination',
          beforeState: before,
          afterState: row,
        });

        return row;
      });

      res.json({ channel: updated });
    }),
  );

  router.delete(
    '/channels/:channelId',
    asyncHandler(async (req, res) => {
      const db = requireDb(deps);
      const wsId = req.auth!.activeWorkspace.workspaceId;
      const channelId = requireParam(req, 'channelId');

      await db.transaction(async (tx) => {
        const before = await requireWorkspaceChannel(tx, wsId, channelId);
        await tx.delete(channelDestinations).where(eq(channelDestinations.id, channelId));

        await auditAdminMutation(tx, req, {
          workspaceId: wsId,
          entityType: 'channel_destination',
          entityId: channelId,
          action: 'delete_channel_destination',
          beforeState: before,
        });
      });

      res.json({ ok: true });
    }),
  );

  return router;
}
