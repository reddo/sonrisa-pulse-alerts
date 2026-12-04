import { z } from 'zod';
import { ConfirmationStateSchema, EventCategorySchema, SeveritySchema } from './events.js';

/**
 * Built-in v1 channel identifiers; open string schema keeps future channels
 * (webhook, teams, sms, push) pluggable without breaking API contracts.
 */
export const BuiltInChannelTypeSchema = z.enum(['email', 'slack']);
export type BuiltInChannelType = z.infer<typeof BuiltInChannelTypeSchema>;

export const ChannelTypeSchema = z.string().trim().min(1).max(40);
export type ChannelType = z.infer<typeof ChannelTypeSchema>;

export const EmailDestinationConfigSchema = z.object({
  emailAddress: z.string().email(),
});
export type EmailDestinationConfig = z.infer<typeof EmailDestinationConfigSchema>;

export const SlackDestinationConfigSchema = z.object({
  slackWorkspaceId: z.string().min(1),
  slackChannelId: z.string().min(1),
  slackChannelName: z.string().optional(),
});
export type SlackDestinationConfig = z.infer<typeof SlackDestinationConfigSchema>;

export const ChannelDestinationSchema = z.object({
  id: z.string().uuid(),
  workspaceId: z.string().uuid(),
  channelType: ChannelTypeSchema,
  label: z.string().min(1).max(120),
  enabled: z.boolean(),
  config: z.record(z.string(), z.unknown()),
  failureReason: z.string().nullable(),
  verifiedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type ChannelDestination = z.infer<typeof ChannelDestinationSchema>;

/**
 * Linked source metadata inside RichAlertPayload (routed via click-tracking URL)
 */
export const AlertSourceLinkSchema = z.object({
  sourceId: z.string().uuid(),
  sourceName: z.string().min(1),
  trackedUrl: z.string().url(),
  canonicalUrl: z.string().url(),
  attributionRequired: z.boolean(),
  attributionText: z.string().nullable(),
  delayMinutes: z.number().int().min(0),
});
export type AlertSourceLink = z.infer<typeof AlertSourceLinkSchema>;

/**
 * Standardized RichAlertPayload consumed by Email, Slack, and future channel integrations
 */
export const RichAlertPayloadSchema = z.object({
  alertId: z.string().uuid(),
  dedupGroupId: z.string().uuid(),
  eventId: z.string().uuid(),
  ruleId: z.string().uuid(),
  ruleName: z.string().min(1),
  workspaceId: z.string().uuid(),
  headline: z.string().min(1),
  summary: z.string().nullable(),
  category: EventCategorySchema,
  severity: SeveritySchema,
  confirmationState: ConfirmationStateSchema,
  distinctSourceCount: z.number().int().min(1),
  combinedWeight: z.number().int().min(1),
  topics: z.array(z.string()),
  entities: z.array(z.string()),
  metrics: z.record(z.string(), z.number()),
  region: z.string().nullable(),
  occurredAt: z.string().datetime(),
  dispatchedAt: z.string().datetime(),
  sources: z.array(AlertSourceLinkSchema).min(1),
  attributionLines: z.array(z.string()),
  maxDelayMinutes: z.number().int().min(0),
});
export type RichAlertPayload = z.infer<typeof RichAlertPayloadSchema>;

/**
 * Dispatch lifecycle states on the core API ledger
 */
export const DispatchStatusSchema = z.enum([
  'queued',
  'leased',
  'sent',
  'retryable_failure',
  'permanent_failure',
]);
export type DispatchStatus = z.infer<typeof DispatchStatusSchema>;

export const DeliveryOutcomeStatusSchema = z.enum([
  'sent',
  'retryable_failure',
  'permanent_failure',
]);
export type DeliveryOutcomeStatus = z.infer<typeof DeliveryOutcomeStatusSchema>;

export interface DeliveryResult {
  status: DeliveryOutcomeStatus;
  providerMessageId?: string;
  errorCode?: string;
  errorMessage?: string;
  retryAfterSeconds?: number;
  /** Populated in zero-key local outbox mode for operator inspection */
  devPreview?: Record<string, unknown>;
}

/**
 * Pluggable NotificationChannel contract implemented by Email, Slack, and future consumers
 */
export interface NotificationChannel {
  readonly channelType: string;
  send(payload: RichAlertPayload, destination: ChannelDestination): Promise<DeliveryResult>;
}

/**
 * API-Driven Integration Consumer Contracts (`/api/v1/integrations/dispatches/*`)
 */
export const ClaimDispatchesRequestSchema = z.object({
  channelType: ChannelTypeSchema,
  batchSize: z.number().int().min(1).max(50).default(10),
  leaseSeconds: z.number().int().min(15).max(300).default(60),
});
export type ClaimDispatchesRequest = z.infer<typeof ClaimDispatchesRequestSchema>;

export const LeasedDispatchItemSchema = z.object({
  dispatchId: z.string().uuid(),
  attemptCount: z.number().int().min(1),
  leaseExpiresAt: z.string().datetime(),
  payload: RichAlertPayloadSchema,
  destination: ChannelDestinationSchema,
});
export type LeasedDispatchItem = z.infer<typeof LeasedDispatchItemSchema>;

export const ClaimDispatchesResponseSchema = z.object({
  dispatches: z.array(LeasedDispatchItemSchema),
});
export type ClaimDispatchesResponse = z.infer<typeof ClaimDispatchesResponseSchema>;

export const ReportDispatchOutcomeSchema = z.object({
  status: DeliveryOutcomeStatusSchema,
  providerMessageId: z.string().optional(),
  errorCode: z.string().max(120).optional(),
  errorMessage: z.string().max(1000).optional(),
  retryAfterSeconds: z.number().int().min(1).max(3600).optional(),
  devPreview: z.record(z.string(), z.unknown()).optional(),
});
export type ReportDispatchOutcome = z.infer<typeof ReportDispatchOutcomeSchema>;
