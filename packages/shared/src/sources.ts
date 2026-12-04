import { z } from 'zod';
import { EventCategorySchema, SeveritySchema } from './events.js';

/**
 * Supported ingestion adapter types (free/keyless out of the box + optional keyed/commercial adapters)
 */
export const SourceAdapterTypeSchema = z.enum([
  'usgs_geojson',
  'noaa_nws',
  'nasa_eonet',
  'gdacs',
  'sec_edgar',
  'crypto_fx',
  'rss_atom',
  'gdelt',
  'newsdata',
  'synthetic',
]);
export type SourceAdapterType = z.infer<typeof SourceAdapterTypeSchema>;

export const SourceHealthStatusSchema = z.enum([
  'healthy',
  'degraded',
  'quarantined',
]);
export type SourceHealthStatus = z.infer<typeof SourceHealthStatusSchema>;

/**
 * Mandatory licensing & compliance metadata tracked on every source
 */
export const SourceLicensingSchema = z.object({
  licenseType: z.string().min(1),
  attributionRequired: z.boolean(),
  attributionText: z.string().nullable(),
  delayMinutes: z.number().int().min(0).default(0),
  redistributionAllowed: z.boolean().default(true),
  termsUrl: z.string().url().nullable(),
});
export type SourceLicensing = z.infer<typeof SourceLicensingSchema>;

/**
 * Global Source configuration managed by `ops_admin`
 * Note: Never store API keys or secrets in `adapterConfig`!
 */
export const SourceSchema = SourceLicensingSchema.extend({
  id: z.string().uuid(),
  slug: z.string().min(1).max(80),
  name: z.string().min(1).max(140),
  category: EventCategorySchema,
  adapterType: SourceAdapterTypeSchema,
  endpointUrl: z.string().url(),
  pollIntervalSeconds: z.number().int().min(15).max(86400),
  enabled: z.boolean(),
  weight: z.number().int().min(1).max(10),
  defaultSeverity: SeveritySchema,
  healthStatus: SourceHealthStatusSchema,
  consecutiveFailures: z.number().int().min(0),
  lastPolledAt: z.string().datetime().nullable(),
  lastSuccessAt: z.string().datetime().nullable(),
  backoffUntil: z.string().datetime().nullable(),
  adapterConfig: z.record(z.string(), z.unknown()).default({}),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type Source = z.infer<typeof SourceSchema>;

export const CreateSourceInputSchema = SourceLicensingSchema.extend({
  slug: z.string().regex(/^[a-z0-9-]+$/, 'Slug must be lowercase alphanumeric with hyphens').max(80),
  name: z.string().trim().min(1).max(140),
  category: EventCategorySchema,
  adapterType: SourceAdapterTypeSchema,
  endpointUrl: z.string().url(),
  pollIntervalSeconds: z.number().int().min(15).max(86400).default(120),
  enabled: z.boolean().default(true),
  weight: z.number().int().min(1).max(10),
  defaultSeverity: SeveritySchema.default('standard'),
  adapterConfig: z.record(z.string(), z.unknown()).default({}),
});
export type CreateSourceInput = z.infer<typeof CreateSourceInputSchema>;

export const UpdateSourceInputSchema = CreateSourceInputSchema.partial().omit({ slug: true });
export type UpdateSourceInput = z.infer<typeof UpdateSourceInputSchema>;

/**
 * Workspace-level source selection (`workspace_source_configs`) managed by `workspace_admin`
 */
export const WorkspaceSourceConfigSchema = z.object({
  id: z.string().uuid(),
  workspaceId: z.string().uuid(),
  sourceId: z.string().uuid(),
  enabled: z.boolean(),
  configOverrides: z.record(z.string(), z.unknown()).default({}),
  updatedAt: z.string().datetime(),
});
export type WorkspaceSourceConfig = z.infer<typeof WorkspaceSourceConfigSchema>;

/**
 * Canonical global topics (`workspaceId = null`) and workspace topics (`workspaceId != null`)
 */
export const TopicSchema = z.object({
  id: z.string().uuid(),
  workspaceId: z.string().uuid().nullable(),
  slug: z.string().min(1).max(80),
  label: z.string().min(1).max(120),
  category: EventCategorySchema,
  keywords: z.array(z.string().min(1)),
  enabled: z.boolean(),
  createdAt: z.string().datetime(),
});
export type Topic = z.infer<typeof TopicSchema>;
