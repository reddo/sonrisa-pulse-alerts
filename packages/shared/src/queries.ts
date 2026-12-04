import { z } from 'zod';
import { ConfirmationStateSchema, EventCategorySchema, SeveritySchema } from './events.ts';

/**
 * Builds a bounded positive integer query-param schema with safe fallback behavior.
 */
export function createBoundedLimitSchema(defaultLimit: number, maxLimit: number) {
  return z
    .union([z.string(), z.number()])
    .optional()
    .transform((raw) => {
      if (raw === undefined || raw === '') return defaultLimit;
      const num = Number(raw);
      if (!Number.isFinite(num) || num <= 0) return defaultLimit;
      return Math.min(Math.floor(num), maxLimit);
    });
}

export const ListEventGroupsQuerySchema = z.object({
  limit: createBoundedLimitSchema(40, 100),
  category: EventCategorySchema.optional(),
  confirmationState: ConfirmationStateSchema.optional(),
  severity: SeveritySchema.optional(),
});
export type ListEventGroupsQuery = z.infer<typeof ListEventGroupsQuerySchema>;

export const ListCanonicalEventsQuerySchema = z.object({
  limit: createBoundedLimitSchema(50, 200),
  category: EventCategorySchema.optional(),
  sourceId: z.uuid({ error: 'sourceId must be a valid UUID' }).optional(),
});
export type ListCanonicalEventsQuery = z.infer<typeof ListCanonicalEventsQuerySchema>;

export const AdminStatsScopeSchema = z.enum(['workspace', 'global']);
export type AdminStatsScope = z.infer<typeof AdminStatsScopeSchema>;

export const AdminStatsQuerySchema = z.object({
  scope: AdminStatsScopeSchema.default('workspace'),
});
export type AdminStatsQuery = z.infer<typeof AdminStatsQuerySchema>;

export const AuditLogsQuerySchema = z.object({
  limit: createBoundedLimitSchema(100, 250),
});
export type AuditLogsQuery = z.infer<typeof AuditLogsQuerySchema>;

export const ListDispatchesQuerySchema = z.object({
  limit: createBoundedLimitSchema(50, 200),
});
export type ListDispatchesQuery = z.infer<typeof ListDispatchesQuerySchema>;
