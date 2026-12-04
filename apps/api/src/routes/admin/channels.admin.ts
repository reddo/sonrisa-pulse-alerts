import { Router } from 'express';
import { z } from 'zod';
import { and, channelDestinations, desc, eq, type DbClient } from '@sonrisa/db';
import {
  EmailDestinationConfigSchema,
  SlackDestinationConfigSchema,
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

const CreateChannelDestinationBodySchema = z.object({
  channelType: z.string().trim().min(1).max(40),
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
  db: DbClient,
  workspaceId: string,
  channelId: string,
) {
  const [channel] = await db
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

      const [created] = await db
        .insert(channelDestinations)
        .values({
          workspaceId: wsId,
          channelType: input.channelType,
          label: input.label,
          enabled: input.enabled,
          config: input.config,
        })
        .returning();

      await auditAdminMutation(db, req, {
        workspaceId: wsId,
        entityType: 'channel_destination',
        entityId: created!.id,
        action: 'create_channel_destination',
        afterState: created,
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

      const before = await requireWorkspaceChannel(db, wsId, channelId);
      if (input.config) {
        validateBuiltInChannelConfig(before.channelType, input.config);
      }

      const [updated] = await db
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

      await auditAdminMutation(db, req, {
        workspaceId: wsId,
        entityType: 'channel_destination',
        entityId: channelId,
        action: 'update_channel_destination',
        beforeState: before,
        afterState: updated,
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
      const before = await requireWorkspaceChannel(db, wsId, channelId);

      await db.delete(channelDestinations).where(eq(channelDestinations.id, channelId));

      await auditAdminMutation(db, req, {
        workspaceId: wsId,
        entityType: 'channel_destination',
        entityId: channelId,
        action: 'delete_channel_destination',
        beforeState: before,
      });

      res.json({ ok: true });
    }),
  );

  return router;
}
