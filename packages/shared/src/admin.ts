import { z } from 'zod';
import { EffectiveUserRoleSchema } from './auth.js';
import { EventCategorySchema } from './events.js';
import { SourceHealthStatusSchema } from './sources.js';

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
  id: z.string().uuid(),
  actorUserId: z.string().uuid(),
  actorEmail: z.string().email().optional(),
  actorRole: EffectiveUserRoleSchema,
  workspaceId: z.string().uuid().nullable(),
  entityType: AuditEntityTypeSchema,
  entityId: z.string(),
  action: z.string().min(1),
  beforeState: z.record(z.string(), z.unknown()).nullable(),
  afterState: z.record(z.string(), z.unknown()).nullable(),
  createdAt: z.string().datetime(),
});
export type AdminAuditLogEntry = z.infer<typeof AdminAuditLogEntrySchema>;

/**
 * Per-source governance & CTR telemetry surfaced in the Admin Stats Dashboard
 */
export const SourceGovernanceStatsSchema = z.object({
  sourceId: z.string().uuid(),
  sourceName: z.string(),
  category: EventCategorySchema,
  enabled: z.boolean(),
  weight: z.number().int().min(1).max(10),
  delayMinutes: z.number().int().min(0),
  redistributionAllowed: z.boolean(),
  attributionRequired: z.boolean(),
  healthStatus: SourceHealthStatusSchema,
  rawEventsCount: z.number().int().min(0),
  confirmedGroupsCount: z.number().int().min(0),
  alertsDispatchedCount: z.number().int().min(0),
  linkClicksCount: z.number().int().min(0),
  ctrPercent: z.number().min(0),
});
export type SourceGovernanceStats = z.infer<typeof SourceGovernanceStatsSchema>;

export const PipelineFunnelStatsSchema = z.object({
  rawEventsCount: z.number().int().min(0),
  dedupGroupsCount: z.number().int().min(0),
  confirmedGroupsCount: z.number().int().min(0),
  dispatchesQueuedCount: z.number().int().min(0),
  dispatchesSentCount: z.number().int().min(0),
  dispatchesFailedCount: z.number().int().min(0),
  totalLinkClicksCount: z.number().int().min(0),
});
export type PipelineFunnelStats = z.infer<typeof PipelineFunnelStatsSchema>;
