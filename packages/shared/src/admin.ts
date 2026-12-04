import { z } from 'zod';
import { EffectiveUserRoleSchema } from './auth.ts';
import { EventCategorySchema } from './events.ts';
import { SourceHealthStatusSchema } from './sources.ts';

export const AuditEntityTypeSchema = z.enum([
  'source',
  'workspace_source_config',
  'topic',
  'channel_destination',
  'workspace_member',
  'service_api_key',
]);
export type AuditEntityType = z.infer<typeof AuditEntityTypeSchema>;

export const AdminAuditLogEntrySchema = z.object({
  id: z.uuid(),
  actorUserId: z.uuid(),
  actorEmail: z.email().optional(),
  actorRole: EffectiveUserRoleSchema,
  workspaceId: z.uuid().nullable(),
  entityType: AuditEntityTypeSchema,
  entityId: z.string(),
  action: z.string().min(1),
  beforeState: z.record(z.string(), z.unknown()).nullable(),
  afterState: z.record(z.string(), z.unknown()).nullable(),
  createdAt: z.iso.datetime({ offset: true }),
});
export type AdminAuditLogEntry = z.infer<typeof AdminAuditLogEntrySchema>;

/**
 * Per-source governance & CTR telemetry surfaced in the Admin Stats Dashboard
 */
export const SourceGovernanceStatsSchema = z.object({
  sourceId: z.uuid(),
  sourceName: z.string(),
  category: EventCategorySchema,
  enabled: z.boolean(),
  weight: z.int().min(1).max(10),
  delayMinutes: z.int().min(0),
  redistributionAllowed: z.boolean(),
  attributionRequired: z.boolean(),
  healthStatus: SourceHealthStatusSchema,
  rawEventsCount: z.int().min(0),
  confirmedGroupsCount: z.int().min(0),
  alertsDispatchedCount: z.int().min(0),
  linkClicksCount: z.int().min(0),
  ctrPercent: z.number().min(0),
});
export type SourceGovernanceStats = z.infer<typeof SourceGovernanceStatsSchema>;

export const PipelineFunnelStatsSchema = z.object({
  rawEventsCount: z.int().min(0),
  dedupGroupsCount: z.int().min(0),
  confirmedGroupsCount: z.int().min(0),
  dispatchesQueuedCount: z.int().min(0),
  dispatchesSentCount: z.int().min(0),
  dispatchesFailedCount: z.int().min(0),
  totalLinkClicksCount: z.int().min(0),
});
export type PipelineFunnelStats = z.infer<typeof PipelineFunnelStatsSchema>;
