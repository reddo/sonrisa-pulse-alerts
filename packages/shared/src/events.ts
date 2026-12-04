import { z } from 'zod';

/**
 * v1 Event Categories (extensible for future categories/sub-types)
 */
export const EventCategorySchema = z.enum([
  'breaking_news',
  'market_movement',
  'natural_disaster',
]);
export type EventCategory = z.infer<typeof EventCategorySchema>;

/**
 * Three-tier severity policy governing confirmation strictness & dispatch latency
 */
export const SeveritySchema = z.enum(['critical', 'high', 'standard']);
export type Severity = z.infer<typeof SeveritySchema>;

export const SEVERITY_PRIORITY: Record<Severity, number> = {
  critical: 10,
  high: 5,
  standard: 1,
};

/**
 * Severity-driven default dispatch latency (seconds) when a rule has no user override
 */
export const SEVERITY_DEFAULT_LATENCY_SECONDS: Record<Severity, number> = {
  critical: 0,
  high: 10,
  standard: 45,
};

/**
 * Canonical confirmation state
 */
export const ConfirmationStateSchema = z.enum(['unconfirmed', 'confirmed']);
export type ConfirmationState = z.infer<typeof ConfirmationStateSchema>;

export const GeoCoordinatesSchema = z.object({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
});
export type GeoCoordinates = z.infer<typeof GeoCoordinatesSchema>;

/**
 * Category-agnostic Canonical Event contract produced by all ingestion normalizers
 */
export const CanonicalEventSchema = z.object({
  eventId: z.string().uuid(),
  dedupGroupId: z.string().uuid(),
  sourceId: z.string().uuid(),
  sourceName: z.string().min(1),
  sourceUrl: z.string().url(),
  externalId: z.string().min(1).optional(),
  title: z.string().min(1),
  summary: z.string().optional(),
  occurredAt: z.string().datetime(),
  ingestedAt: z.string().datetime(),
  category: EventCategorySchema,
  topics: z.array(z.string()),
  entities: z.array(z.string()),
  metrics: z.record(z.string(), z.number()),
  region: z.string().nullable(),
  geo: GeoCoordinatesSchema.nullable(),
  severity: SeveritySchema,
  sourceWeight: z.number().int().min(1).max(10),
  confirmationState: ConfirmationStateSchema,
});
export type CanonicalEvent = z.infer<typeof CanonicalEventSchema>;

/**
 * Locked-in v1 Multi-Source Weighted Confirmation Thresholds:
 * - critical: >= 1 source with weight >= 8 OR combined distinct-source weight >= 10
 * - high:     combined distinct-source weight >= 10
 * - standard: >= 2 distinct sources AND combined distinct-source weight >= 8
 */
export const CONFIRMATION_THRESHOLDS = {
  critical: {
    singleAuthoritativeWeight: 8,
    combinedWeight: 10,
  },
  high: {
    combinedWeight: 10,
  },
  standard: {
    minDistinctSources: 2,
    combinedWeight: 8,
  },
} as const;

export interface ConfirmationEvaluationInput {
  severity: Severity;
  /** Map of distinct sourceId -> source weight (1..10) within a dedupGroupId */
  sourceWeights: Record<string, number>;
}

export interface ConfirmationEvaluationResult {
  confirmationState: ConfirmationState;
  distinctSourceCount: number;
  combinedWeight: number;
  maxSourceWeight: number;
}

/**
 * Pure deterministic evaluator for v1 severity-tier confirmation rules.
 */
export function evaluateConfirmationPolicy(
  input: ConfirmationEvaluationInput,
): ConfirmationEvaluationResult {
  const weights = Object.values(input.sourceWeights);
  const distinctSourceCount = weights.length;
  const combinedWeight = weights.reduce((acc, w) => acc + w, 0);
  const maxSourceWeight = weights.length > 0 ? Math.max(...weights) : 0;

  let confirmed = false;
  switch (input.severity) {
    case 'critical':
      confirmed =
        maxSourceWeight >= CONFIRMATION_THRESHOLDS.critical.singleAuthoritativeWeight ||
        combinedWeight >= CONFIRMATION_THRESHOLDS.critical.combinedWeight;
      break;
    case 'high':
      confirmed = combinedWeight >= CONFIRMATION_THRESHOLDS.high.combinedWeight;
      break;
    case 'standard':
      confirmed =
        distinctSourceCount >= CONFIRMATION_THRESHOLDS.standard.minDistinctSources &&
        combinedWeight >= CONFIRMATION_THRESHOLDS.standard.combinedWeight;
      break;
  }

  return {
    confirmationState: confirmed ? 'confirmed' : 'unconfirmed',
    distinctSourceCount,
    combinedWeight,
    maxSourceWeight,
  };
}
