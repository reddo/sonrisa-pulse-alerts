import { z } from 'zod';
import { EventCategorySchema } from './events.ts';

/**
 * Numeric / percentage threshold operators for flat v1 rule matching
 */
export const ThresholdOperatorSchema = z.enum([
  'gte', // metric >= value (e.g., seismic magnitude >= 6.0)
  'lte', // metric <= value (e.g., pctChange <= -5.0)
  'abs_gte', // Math.abs(metric) >= value (e.g., |pctChange| >= 5.0)
  'eq', // metric === value
]);
export type ThresholdOperator = z.infer<typeof ThresholdOperatorSchema>;

export const RuleThresholdSchema = z.object({
  metric: z.string().min(1),
  operator: ThresholdOperatorSchema,
  value: z.number(),
});
export type RuleThreshold = z.infer<typeof RuleThresholdSchema>;

/**
 * Delivery cadence (v1 defaults to realtime; extensible for digest/quiet hours)
 */
export const AlertCadenceSchema = z.enum(['realtime', 'digest']);
export type AlertCadence = z.infer<typeof AlertCadenceSchema>;

/**
 * Unrefined, default-free base shape of mutable rule fields.
 * Reused via `.shape` and `.partial()` so Create and Update schemas never drift.
 */
export const AlertRuleMutableFieldsSchema = z.object({
  name: z.string().trim().min(1).max(120),
  enabled: z.boolean(),
  category: EventCategorySchema.nullable(),
  keywordOrTopic: z.string().trim().min(1).nullable(),
  entity: z.string().trim().min(1).nullable(),
  region: z.string().trim().min(1).nullable(),
  threshold: RuleThresholdSchema.nullable(),
  cadence: AlertCadenceSchema,
  latencyOverrideSeconds: z.int().min(0).max(86400).nullable(),
  destinationIds: z.array(z.uuid()).min(1, {
    error: 'Select at least one notification destination',
  }),
});

/**
 * Flat v1 User Alert Rule contract (no AND/OR boolean trees in v1;
 * `ruleOperatorsExt` preserves JSONB extensibility for v2).
 */
export const AlertRuleSchema = z.object({
  ...AlertRuleMutableFieldsSchema.shape,
  id: z.uuid(),
  workspaceId: z.uuid(),
  createdByUserId: z.uuid(),
  destinationIds: z.array(z.uuid()),
  cadence: AlertCadenceSchema.default('realtime'),
  ruleOperatorsExt: z.record(z.string(), z.unknown()).default({}),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type AlertRule = z.infer<typeof AlertRuleSchema>;

export const CreateAlertRuleInputSchema = z
  .object({
    name: AlertRuleMutableFieldsSchema.shape.name,
    enabled: AlertRuleMutableFieldsSchema.shape.enabled.default(true),
    category: AlertRuleMutableFieldsSchema.shape.category.default(null),
    keywordOrTopic: AlertRuleMutableFieldsSchema.shape.keywordOrTopic.default(null),
    entity: AlertRuleMutableFieldsSchema.shape.entity.default(null),
    region: AlertRuleMutableFieldsSchema.shape.region.default(null),
    threshold: AlertRuleMutableFieldsSchema.shape.threshold.default(null),
    cadence: AlertRuleMutableFieldsSchema.shape.cadence.default('realtime'),
    latencyOverrideSeconds: AlertRuleMutableFieldsSchema.shape.latencyOverrideSeconds.default(null),
    destinationIds: AlertRuleMutableFieldsSchema.shape.destinationIds,
    ruleOperatorsExt: z.record(z.string(), z.unknown()).optional(),
  })
  .refine(
    (rule) =>
      rule.category !== null ||
      rule.keywordOrTopic !== null ||
      rule.entity !== null ||
      rule.region !== null ||
      rule.threshold !== null,
    {
      error:
        'Specify at least one filter condition (category, keyword/topic, entity, region, or threshold)',
    },
  );
export type CreateAlertRuleInput = z.infer<typeof CreateAlertRuleInputSchema>;

/**
 * Partial update contract derived from `AlertRuleMutableFieldsSchema` (without defaults
 * so omitted keys stay `undefined` during PATCH updates in Zod 4).
 */
export const UpdateAlertRuleInputSchema = AlertRuleMutableFieldsSchema.partial();
export type UpdateAlertRuleInput = z.infer<typeof UpdateAlertRuleInputSchema>;

/**
 * Pure flat rule evaluation helper shared across API validation/testing and core evaluation worker.
 * Per spec: all specified fields on a rule must match; if a rule specifies `region` or `threshold`
 * and the incoming event lacks that field, the event does NOT match.
 */
export function matchesFlatAlertRule(
  rule: Pick<
    AlertRule,
    'enabled' | 'category' | 'keywordOrTopic' | 'entity' | 'region' | 'threshold'
  >,
  event: {
    category: z.infer<typeof EventCategorySchema>;
    title: string;
    summary?: string;
    topics: string[];
    entities: string[];
    region: string | null;
    metrics: Record<string, number>;
  },
): boolean {
  if (!rule.enabled) {
    return false;
  }

  if (rule.category !== null && rule.category !== event.category) {
    return false;
  }

  if (rule.keywordOrTopic !== null) {
    const needle = rule.keywordOrTopic.toLowerCase();
    const topicHit = event.topics.some((t) => t.toLowerCase().includes(needle));
    const titleHit = event.title.toLowerCase().includes(needle);
    const summaryHit = (event.summary ?? '').toLowerCase().includes(needle);
    if (!topicHit && !titleHit && !summaryHit) {
      return false;
    }
  }

  if (rule.entity !== null) {
    const targetEntity = rule.entity.toLowerCase();
    const entityHit = event.entities.some(
      (e) => e.toLowerCase() === targetEntity || e.toLowerCase().includes(targetEntity),
    );
    if (!entityHit) {
      return false;
    }
  }

  if (rule.region !== null) {
    if (!event.region) {
      return false;
    }
    if (!event.region.toLowerCase().includes(rule.region.toLowerCase())) {
      return false;
    }
  }

  if (rule.threshold !== null) {
    const metricVal = event.metrics[rule.threshold.metric];
    if (typeof metricVal !== 'number' || Number.isNaN(metricVal)) {
      return false;
    }
    switch (rule.threshold.operator) {
      case 'gte':
        if (!(metricVal >= rule.threshold.value)) return false;
        break;
      case 'lte':
        if (!(metricVal <= rule.threshold.value)) return false;
        break;
      case 'abs_gte':
        if (!(Math.abs(metricVal) >= rule.threshold.value)) return false;
        break;
      case 'eq':
        if (!(metricVal === rule.threshold.value)) return false;
        break;
    }
  }

  return true;
}
