import { z } from 'zod';
import { EventCategorySchema, SeveritySchema } from './events.ts';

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

export const SourceHealthStatusSchema = z.enum(['healthy', 'degraded', 'quarantined']);
export type SourceHealthStatus = z.infer<typeof SourceHealthStatusSchema>;

/**
 * Base licensing fields (without defaults) so partial PATCH schemas do not apply defaults to omitted keys.
 */
const SourceLicensingBaseFieldsSchema = z.object({
  licenseType: z.string().min(1),
  attributionRequired: z.boolean(),
  attributionText: z.string().nullable(),
  delayMinutes: z.int().min(0),
  redistributionAllowed: z.boolean(),
  termsUrl: z.url().nullable(),
});

/**
 * Mandatory licensing & compliance metadata tracked on every source
 */
export const SourceLicensingSchema = z.object({
  ...SourceLicensingBaseFieldsSchema.shape,
  delayMinutes: SourceLicensingBaseFieldsSchema.shape.delayMinutes.default(0),
  redistributionAllowed: SourceLicensingBaseFieldsSchema.shape.redistributionAllowed.default(true),
});
export type SourceLicensing = z.infer<typeof SourceLicensingSchema>;

/**
 * Editable operational source fields (without defaults) shared between Create and Update schemas.
 */
const SourceEditableFieldsSchema = z.object({
  ...SourceLicensingBaseFieldsSchema.shape,
  slug: z
    .string()
    .regex(/^[a-z0-9-]+$/, { error: 'Slug must be lowercase alphanumeric with hyphens' })
    .max(80),
  name: z.string().trim().min(1).max(140),
  category: EventCategorySchema,
  adapterType: SourceAdapterTypeSchema,
  endpointUrl: z.url(),
  pollIntervalSeconds: z.int().min(15).max(86400),
  enabled: z.boolean(),
  weight: z.int().min(1).max(10),
  defaultSeverity: SeveritySchema,
  adapterConfig: z.record(z.string(), z.unknown()),
});

/**
 * Global Source configuration managed by `ops_admin`
 * Note: Never store API keys or secrets in `adapterConfig`!
 */
export const SourceSchema = z.object({
  ...SourceLicensingSchema.shape,
  id: z.uuid(),
  slug: z.string().min(1).max(80),
  name: z.string().min(1).max(140),
  category: EventCategorySchema,
  adapterType: SourceAdapterTypeSchema,
  endpointUrl: z.url(),
  pollIntervalSeconds: z.int().min(15).max(86400),
  enabled: z.boolean(),
  weight: z.int().min(1).max(10),
  defaultSeverity: SeveritySchema,
  healthStatus: SourceHealthStatusSchema,
  consecutiveFailures: z.int().min(0),
  lastPolledAt: z.iso.datetime({ offset: true }).nullable(),
  lastSuccessAt: z.iso.datetime({ offset: true }).nullable(),
  backoffUntil: z.iso.datetime({ offset: true }).nullable(),
  adapterConfig: z.record(z.string(), z.unknown()).default({}),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type Source = z.infer<typeof SourceSchema>;

export const CreateSourceInputSchema = z.object({
  ...SourceEditableFieldsSchema.shape,
  delayMinutes: SourceEditableFieldsSchema.shape.delayMinutes.default(0),
  redistributionAllowed: SourceEditableFieldsSchema.shape.redistributionAllowed.default(true),
  pollIntervalSeconds: SourceEditableFieldsSchema.shape.pollIntervalSeconds.default(120),
  enabled: SourceEditableFieldsSchema.shape.enabled.default(true),
  defaultSeverity: SourceEditableFieldsSchema.shape.defaultSeverity.default('standard'),
  adapterConfig: SourceEditableFieldsSchema.shape.adapterConfig.default({}),
});
export type CreateSourceInput = z.infer<typeof CreateSourceInputSchema>;

export const UpdateSourceInputSchema = SourceEditableFieldsSchema.omit({ slug: true }).partial();
export type UpdateSourceInput = z.infer<typeof UpdateSourceInputSchema>;

/**
 * Workspace-level source selection (`workspace_source_configs`) managed by `workspace_admin`
 */
export const WorkspaceSourceConfigSchema = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  sourceId: z.uuid(),
  enabled: z.boolean(),
  configOverrides: z.record(z.string(), z.unknown()).default({}),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type WorkspaceSourceConfig = z.infer<typeof WorkspaceSourceConfigSchema>;

/**
 * Canonical global topics (`workspaceId = null`) and workspace topics (`workspaceId != null`)
 */
export const TopicSchema = z.object({
  id: z.uuid(),
  workspaceId: z.uuid().nullable(),
  slug: z.string().min(1).max(80),
  label: z.string().min(1).max(120),
  category: EventCategorySchema,
  keywords: z.array(z.string().min(1)),
  enabled: z.boolean(),
  createdAt: z.iso.datetime({ offset: true }),
});
export type Topic = z.infer<typeof TopicSchema>;
