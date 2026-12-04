import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import type {
  AuditEntityType,
  ConfirmationState,
  DispatchStatus,
  EffectiveUserRole,
  EventCategory,
  GeoCoordinates,
  RichAlertPayload,
  RuleThreshold,
  Severity,
  SourceAdapterType,
  SourceHealthStatus,
  WorkspaceRole,
} from '@sonrisa/shared';

// ============================================================================
// 1. Workspaces, Users, Pre-Provisioned Membership, Sessions & Service Keys
// ============================================================================

export const workspaces = pgTable(
  'workspaces',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('workspaces_slug_uidx').on(t.slug)],
);

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: text('email').notNull(),
    googleSub: text('google_sub'),
    name: text('name'),
    avatarUrl: text('avatar_url'),
    isOpsAdmin: boolean('is_ops_admin').default(false).notNull(),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('users_email_uidx').on(t.email),
    uniqueIndex('users_google_sub_uidx').on(t.googleSub),
  ],
);

export const workspaceMembers = pgTable(
  'workspace_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    role: text('role').$type<WorkspaceRole>().default('member').notNull(),
    createdByUserId: uuid('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('workspace_members_ws_email_uidx').on(t.workspaceId, t.email),
    index('workspace_members_email_idx').on(t.email),
  ],
);

export const appSessions = pgTable(
  'app_sessions',
  {
    id: text('id').primaryKey(), // SHA-256 hash of raw session cookie token
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    activeWorkspaceId: uuid('active_workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('app_sessions_user_idx').on(t.userId)],
);

export const serviceApiKeys = pgTable(
  'service_api_keys',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    keyPrefix: text('key_prefix').notNull(),
    keyHash: text('key_hash').notNull(),
    scopes: text('scopes').array().notNull(),
    workspaceId: uuid('workspace_id').references(() => workspaces.id, { onDelete: 'cascade' }),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdByUserId: uuid('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('service_api_keys_hash_uidx').on(t.keyHash)],
);

// ============================================================================
// 2. Global Sources, Licensing Metadata, Workspace Configs & Topics
// ============================================================================

export const sources = pgTable(
  'sources',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    category: text('category').$type<EventCategory>().notNull(),
    adapterType: text('adapter_type').$type<SourceAdapterType>().notNull(),
    endpointUrl: text('endpoint_url').notNull(),
    pollIntervalSeconds: integer('poll_interval_seconds').default(120).notNull(),
    enabled: boolean('enabled').default(true).notNull(),
    weight: integer('weight').default(5).notNull(),
    defaultSeverity: text('default_severity').$type<Severity>().default('standard').notNull(),
    etag: text('etag'),
    lastModified: text('last_modified'),
    lastPolledAt: timestamp('last_polled_at', { withTimezone: true }),
    lastSuccessAt: timestamp('last_success_at', { withTimezone: true }),
    consecutiveFailures: integer('consecutive_failures').default(0).notNull(),
    backoffUntil: timestamp('backoff_until', { withTimezone: true }),
    healthStatus: text('health_status')
      .$type<SourceHealthStatus>()
      .default('healthy')
      .notNull(),
    adapterConfig: jsonb('adapter_config')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),

    // Mandatory Licensing & Compliance Metadata
    licenseType: text('license_type').notNull(),
    attributionRequired: boolean('attribution_required').default(true).notNull(),
    attributionText: text('attribution_text'),
    delayMinutes: integer('delay_minutes').default(0).notNull(),
    redistributionAllowed: boolean('redistribution_allowed').default(true).notNull(),
    termsUrl: text('terms_url'),

    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('sources_slug_uidx').on(t.slug),
    index('sources_category_enabled_idx').on(t.category, t.enabled),
  ],
);

export const workspaceSourceConfigs = pgTable(
  'workspace_source_configs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    sourceId: uuid('source_id')
      .notNull()
      .references(() => sources.id, { onDelete: 'cascade' }),
    enabled: boolean('enabled').default(true).notNull(),
    configOverrides: jsonb('config_overrides')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('workspace_source_configs_ws_source_uidx').on(t.workspaceId, t.sourceId),
  ],
);

export const topics = pgTable(
  'topics',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id').references(() => workspaces.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull(),
    label: text('label').notNull(),
    category: text('category').$type<EventCategory>().notNull(),
    keywords: text('keywords').array().notNull(),
    enabled: boolean('enabled').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('topics_workspace_category_idx').on(t.workspaceId, t.category)],
);

// ============================================================================
// 3. Deduplication Groups & Canonical Events
// ============================================================================

export const dedupGroups = pgTable(
  'dedup_groups',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    fingerprint: text('fingerprint').notNull(),
    category: text('category').$type<EventCategory>().notNull(),
    canonicalTitle: text('canonical_title').notNull(),
    severity: text('severity').$type<Severity>().notNull(),
    confirmationState: text('confirmation_state')
      .$type<ConfirmationState>()
      .default('unconfirmed')
      .notNull(),
    distinctSourceCount: integer('distinct_source_count').default(1).notNull(),
    combinedWeight: integer('combined_weight').default(1).notNull(),
    sourceWeights: jsonb('source_weights').$type<Record<string, number>>().default({}).notNull(),
    latestMetrics: jsonb('latest_metrics').$type<Record<string, number>>().default({}).notNull(),
    region: text('region'),
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).defaultNow().notNull(),
    windowExpiresAt: timestamp('window_expires_at', { withTimezone: true }).notNull(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('dedup_groups_fingerprint_window_idx').on(t.fingerprint, t.windowExpiresAt),
    index('dedup_groups_state_updated_idx').on(t.confirmationState, t.updatedAt),
  ],
);

export const canonicalEvents = pgTable(
  'canonical_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    dedupGroupId: uuid('dedup_group_id')
      .notNull()
      .references(() => dedupGroups.id, { onDelete: 'cascade' }),
    sourceId: uuid('source_id')
      .notNull()
      .references(() => sources.id, { onDelete: 'cascade' }),
    externalId: text('external_id'),
    sourceName: text('source_name').notNull(),
    sourceUrl: text('source_url').notNull(),
    title: text('title').notNull(),
    summary: text('summary'),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    ingestedAt: timestamp('ingested_at', { withTimezone: true }).defaultNow().notNull(),
    category: text('category').$type<EventCategory>().notNull(),
    topics: text('topics').array().notNull(),
    entities: text('entities').array().notNull(),
    metrics: jsonb('metrics').$type<Record<string, number>>().default({}).notNull(),
    region: text('region'),
    geo: jsonb('geo').$type<GeoCoordinates | null>(),
    severity: text('severity').$type<Severity>().notNull(),
    sourceWeight: integer('source_weight').notNull(),
    confirmationState: text('confirmation_state')
      .$type<ConfirmationState>()
      .default('unconfirmed')
      .notNull(),
    rawPayload: jsonb('raw_payload').$type<Record<string, unknown>>().default({}).notNull(),
  },
  (t) => [
    index('canonical_events_dedup_idx').on(t.dedupGroupId),
    index('canonical_events_source_external_idx').on(t.sourceId, t.externalId),
    index('canonical_events_ingested_idx').on(t.ingestedAt),
  ],
);

// ============================================================================
// 4. Channel Destinations, Flat Alert Rules & API-Driven Dispatches
// ============================================================================

export const channelDestinations = pgTable(
  'channel_destinations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    channelType: text('channel_type').notNull(),
    label: text('label').notNull(),
    enabled: boolean('enabled').default(true).notNull(),
    config: jsonb('config').$type<Record<string, unknown>>().default({}).notNull(),
    failureReason: text('failure_reason'),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('channel_destinations_ws_type_idx').on(t.workspaceId, t.channelType)],
);

export const alertRules = pgTable(
  'alert_rules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    createdByUserId: uuid('created_by_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    enabled: boolean('enabled').default(true).notNull(),
    category: text('category').$type<EventCategory | null>(),
    keywordOrTopic: text('keyword_or_topic'),
    entity: text('entity'),
    region: text('region'),
    threshold: jsonb('threshold').$type<RuleThreshold | null>(),
    cadence: text('cadence').default('realtime').notNull(),
    latencyOverrideSeconds: integer('latency_override_seconds'),
    ruleOperatorsExt: jsonb('rule_operators_ext')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('alert_rules_workspace_enabled_idx').on(t.workspaceId, t.enabled)],
);

export const alertRuleDestinations = pgTable(
  'alert_rule_destinations',
  {
    ruleId: uuid('rule_id')
      .notNull()
      .references(() => alertRules.id, { onDelete: 'cascade' }),
    destinationId: uuid('destination_id')
      .notNull()
      .references(() => channelDestinations.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.ruleId, t.destinationId] })],
);

export const alertDispatches = pgTable(
  'alert_dispatches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    ruleId: uuid('rule_id')
      .notNull()
      .references(() => alertRules.id, { onDelete: 'cascade' }),
    dedupGroupId: uuid('dedup_group_id')
      .notNull()
      .references(() => dedupGroups.id, { onDelete: 'cascade' }),
    eventId: uuid('event_id')
      .notNull()
      .references(() => canonicalEvents.id, { onDelete: 'cascade' }),
    destinationId: uuid('destination_id')
      .notNull()
      .references(() => channelDestinations.id, { onDelete: 'cascade' }),
    channelType: text('channel_type').notNull(),
    severity: text('severity').$type<Severity>().notNull(),
    severityPriority: integer('severity_priority').default(1).notNull(),
    status: text('status').$type<DispatchStatus>().default('queued').notNull(),
    scheduledFor: timestamp('scheduled_for', { withTimezone: true }).defaultNow().notNull(),
    leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }),
    leasedByKeyId: uuid('leased_by_key_id').references(() => serviceApiKeys.id, {
      onDelete: 'set null',
    }),
    attemptCount: integer('attempt_count').default(0).notNull(),
    providerMessageId: text('provider_message_id'),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    devPreview: jsonb('dev_preview').$type<Record<string, unknown> | null>(),
    payloadSnapshot: jsonb('payload_snapshot').$type<RichAlertPayload>().notNull(),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('alert_dispatches_rule_group_dest_uidx').on(
      t.ruleId,
      t.dedupGroupId,
      t.destinationId,
    ),
    index('alert_dispatches_claim_idx').on(
      t.channelType,
      t.status,
      t.severityPriority,
      t.scheduledFor,
    ),
    index('alert_dispatches_ws_created_idx').on(t.workspaceId, t.createdAt),
    index('alert_dispatches_dedup_group_idx').on(t.dedupGroupId),
  ],
);

// ============================================================================
// 5. Lightweight Click Tracking & Admin Audit Trail
// ============================================================================

export const trackedLinks = pgTable(
  'tracked_links',
  {
    clickToken: text('click_token').primaryKey(),
    targetUrl: text('target_url').notNull(),
    alertId: uuid('alert_id').notNull(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => canonicalEvents.id, { onDelete: 'cascade' }),
    sourceId: uuid('source_id')
      .notNull()
      .references(() => sources.id, { onDelete: 'cascade' }),
    ruleId: uuid('rule_id')
      .notNull()
      .references(() => alertRules.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    channel: text('channel').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('tracked_links_source_idx').on(t.sourceId)],
);

export const linkClicks = pgTable(
  'link_clicks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    clickToken: text('click_token')
      .notNull()
      .references(() => trackedLinks.clickToken, { onDelete: 'cascade' }),
    alertId: uuid('alert_id').notNull(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => canonicalEvents.id, { onDelete: 'cascade' }),
    sourceId: uuid('source_id')
      .notNull()
      .references(() => sources.id, { onDelete: 'cascade' }),
    ruleId: uuid('rule_id')
      .notNull()
      .references(() => alertRules.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    channel: text('channel').notNull(),
    clickedAt: timestamp('clicked_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('link_clicks_source_idx').on(t.sourceId),
    index('link_clicks_workspace_idx').on(t.workspaceId),
  ],
);

export const adminAuditLogs = pgTable(
  'admin_audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    actorUserId: uuid('actor_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    actorRole: text('actor_role').$type<EffectiveUserRole>().notNull(),
    workspaceId: uuid('workspace_id').references(() => workspaces.id, { onDelete: 'set null' }),
    entityType: text('entity_type').$type<AuditEntityType>().notNull(),
    entityId: text('entity_id').notNull(),
    action: text('action').notNull(),
    beforeState: jsonb('before_state').$type<Record<string, unknown> | null>(),
    afterState: jsonb('after_state').$type<Record<string, unknown> | null>(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('admin_audit_logs_created_idx').on(t.createdAt)],
);

// ============================================================================
// 6. Drizzle ORM Relations (per drizzle-orm-patterns)
// ============================================================================

export const workspacesRelations = relations(workspaces, ({ many }) => ({
  members: many(workspaceMembers),
  sessions: many(appSessions),
  serviceApiKeys: many(serviceApiKeys),
  sourceConfigs: many(workspaceSourceConfigs),
  topics: many(topics),
  channelDestinations: many(channelDestinations),
  alertRules: many(alertRules),
  alertDispatches: many(alertDispatches),
  trackedLinks: many(trackedLinks),
  linkClicks: many(linkClicks),
  auditLogs: many(adminAuditLogs),
}));

export const usersRelations = relations(users, ({ many }) => ({
  memberships: many(workspaceMembers, { relationName: 'memberUser' }),
  createdMemberships: many(workspaceMembers, { relationName: 'memberCreatedBy' }),
  sessions: many(appSessions),
  createdServiceKeys: many(serviceApiKeys),
  createdAlertRules: many(alertRules),
  auditLogs: many(adminAuditLogs),
}));

export const workspaceMembersRelations = relations(workspaceMembers, ({ one }) => ({
  workspace: one(workspaces, {
    fields: [workspaceMembers.workspaceId],
    references: [workspaces.id],
  }),
  user: one(users, {
    fields: [workspaceMembers.userId],
    references: [users.id],
    relationName: 'memberUser',
  }),
  createdByUser: one(users, {
    fields: [workspaceMembers.createdByUserId],
    references: [users.id],
    relationName: 'memberCreatedBy',
  }),
}));

export const appSessionsRelations = relations(appSessions, ({ one }) => ({
  user: one(users, {
    fields: [appSessions.userId],
    references: [users.id],
  }),
  activeWorkspace: one(workspaces, {
    fields: [appSessions.activeWorkspaceId],
    references: [workspaces.id],
  }),
}));

export const serviceApiKeysRelations = relations(serviceApiKeys, ({ one, many }) => ({
  workspace: one(workspaces, {
    fields: [serviceApiKeys.workspaceId],
    references: [workspaces.id],
  }),
  createdByUser: one(users, {
    fields: [serviceApiKeys.createdByUserId],
    references: [users.id],
  }),
  leasedDispatches: many(alertDispatches),
}));

export const sourcesRelations = relations(sources, ({ many }) => ({
  workspaceConfigs: many(workspaceSourceConfigs),
  canonicalEvents: many(canonicalEvents),
  trackedLinks: many(trackedLinks),
  linkClicks: many(linkClicks),
}));

export const workspaceSourceConfigsRelations = relations(workspaceSourceConfigs, ({ one }) => ({
  workspace: one(workspaces, {
    fields: [workspaceSourceConfigs.workspaceId],
    references: [workspaces.id],
  }),
  source: one(sources, {
    fields: [workspaceSourceConfigs.sourceId],
    references: [sources.id],
  }),
}));

export const topicsRelations = relations(topics, ({ one }) => ({
  workspace: one(workspaces, {
    fields: [topics.workspaceId],
    references: [workspaces.id],
  }),
}));

export const dedupGroupsRelations = relations(dedupGroups, ({ many }) => ({
  events: many(canonicalEvents),
  dispatches: many(alertDispatches),
}));

export const canonicalEventsRelations = relations(canonicalEvents, ({ one, many }) => ({
  dedupGroup: one(dedupGroups, {
    fields: [canonicalEvents.dedupGroupId],
    references: [dedupGroups.id],
  }),
  source: one(sources, {
    fields: [canonicalEvents.sourceId],
    references: [sources.id],
  }),
  dispatches: many(alertDispatches),
  trackedLinks: many(trackedLinks),
  linkClicks: many(linkClicks),
}));

export const channelDestinationsRelations = relations(channelDestinations, ({ one, many }) => ({
  workspace: one(workspaces, {
    fields: [channelDestinations.workspaceId],
    references: [workspaces.id],
  }),
  ruleLinks: many(alertRuleDestinations),
  dispatches: many(alertDispatches),
}));

export const alertRulesRelations = relations(alertRules, ({ one, many }) => ({
  workspace: one(workspaces, {
    fields: [alertRules.workspaceId],
    references: [workspaces.id],
  }),
  createdByUser: one(users, {
    fields: [alertRules.createdByUserId],
    references: [users.id],
  }),
  destinationLinks: many(alertRuleDestinations),
  dispatches: many(alertDispatches),
  trackedLinks: many(trackedLinks),
  linkClicks: many(linkClicks),
}));

export const alertRuleDestinationsRelations = relations(alertRuleDestinations, ({ one }) => ({
  rule: one(alertRules, {
    fields: [alertRuleDestinations.ruleId],
    references: [alertRules.id],
  }),
  destination: one(channelDestinations, {
    fields: [alertRuleDestinations.destinationId],
    references: [channelDestinations.id],
  }),
}));

export const alertDispatchesRelations = relations(alertDispatches, ({ one }) => ({
  workspace: one(workspaces, {
    fields: [alertDispatches.workspaceId],
    references: [workspaces.id],
  }),
  rule: one(alertRules, {
    fields: [alertDispatches.ruleId],
    references: [alertRules.id],
  }),
  dedupGroup: one(dedupGroups, {
    fields: [alertDispatches.dedupGroupId],
    references: [dedupGroups.id],
  }),
  event: one(canonicalEvents, {
    fields: [alertDispatches.eventId],
    references: [canonicalEvents.id],
  }),
  destination: one(channelDestinations, {
    fields: [alertDispatches.destinationId],
    references: [channelDestinations.id],
  }),
  leasedByKey: one(serviceApiKeys, {
    fields: [alertDispatches.leasedByKeyId],
    references: [serviceApiKeys.id],
  }),
}));

export const trackedLinksRelations = relations(trackedLinks, ({ one, many }) => ({
  event: one(canonicalEvents, {
    fields: [trackedLinks.eventId],
    references: [canonicalEvents.id],
  }),
  source: one(sources, {
    fields: [trackedLinks.sourceId],
    references: [sources.id],
  }),
  rule: one(alertRules, {
    fields: [trackedLinks.ruleId],
    references: [alertRules.id],
  }),
  workspace: one(workspaces, {
    fields: [trackedLinks.workspaceId],
    references: [workspaces.id],
  }),
  clicks: many(linkClicks),
}));

export const linkClicksRelations = relations(linkClicks, ({ one }) => ({
  trackedLink: one(trackedLinks, {
    fields: [linkClicks.clickToken],
    references: [trackedLinks.clickToken],
  }),
  event: one(canonicalEvents, {
    fields: [linkClicks.eventId],
    references: [canonicalEvents.id],
  }),
  source: one(sources, {
    fields: [linkClicks.sourceId],
    references: [sources.id],
  }),
  rule: one(alertRules, {
    fields: [linkClicks.ruleId],
    references: [alertRules.id],
  }),
  workspace: one(workspaces, {
    fields: [linkClicks.workspaceId],
    references: [workspaces.id],
  }),
}));

export const adminAuditLogsRelations = relations(adminAuditLogs, ({ one }) => ({
  actorUser: one(users, {
    fields: [adminAuditLogs.actorUserId],
    references: [users.id],
  }),
  workspace: one(workspaces, {
    fields: [adminAuditLogs.workspaceId],
    references: [workspaces.id],
  }),
}));

// ============================================================================
// 7. Exported Inferred Row & Insert Types ($inferSelect / $inferInsert)
// ============================================================================

export type WorkspaceRow = typeof workspaces.$inferSelect;
export type NewWorkspaceRow = typeof workspaces.$inferInsert;

export type UserRow = typeof users.$inferSelect;
export type NewUserRow = typeof users.$inferInsert;

export type WorkspaceMemberRow = typeof workspaceMembers.$inferSelect;
export type NewWorkspaceMemberRow = typeof workspaceMembers.$inferInsert;

export type AppSessionRow = typeof appSessions.$inferSelect;
export type NewAppSessionRow = typeof appSessions.$inferInsert;

export type ServiceApiKeyRow = typeof serviceApiKeys.$inferSelect;
export type NewServiceApiKeyRow = typeof serviceApiKeys.$inferInsert;

export type SourceRow = typeof sources.$inferSelect;
export type NewSourceRow = typeof sources.$inferInsert;

export type WorkspaceSourceConfigRow = typeof workspaceSourceConfigs.$inferSelect;
export type NewWorkspaceSourceConfigRow = typeof workspaceSourceConfigs.$inferInsert;

export type TopicRow = typeof topics.$inferSelect;
export type NewTopicRow = typeof topics.$inferInsert;

export type DedupGroupRow = typeof dedupGroups.$inferSelect;
export type NewDedupGroupRow = typeof dedupGroups.$inferInsert;

export type CanonicalEventRow = typeof canonicalEvents.$inferSelect;
export type NewCanonicalEventRow = typeof canonicalEvents.$inferInsert;

export type ChannelDestinationRow = typeof channelDestinations.$inferSelect;
export type NewChannelDestinationRow = typeof channelDestinations.$inferInsert;

export type AlertRuleRow = typeof alertRules.$inferSelect;
export type NewAlertRuleRow = typeof alertRules.$inferInsert;

export type AlertRuleDestinationRow = typeof alertRuleDestinations.$inferSelect;
export type NewAlertRuleDestinationRow = typeof alertRuleDestinations.$inferInsert;

export type AlertDispatchRow = typeof alertDispatches.$inferSelect;
export type NewAlertDispatchRow = typeof alertDispatches.$inferInsert;

export type TrackedLinkRow = typeof trackedLinks.$inferSelect;
export type NewTrackedLinkRow = typeof trackedLinks.$inferInsert;

export type LinkClickRow = typeof linkClicks.$inferSelect;
export type NewLinkClickRow = typeof linkClicks.$inferInsert;

export type AdminAuditLogRow = typeof adminAuditLogs.$inferSelect;
export type NewAdminAuditLogRow = typeof adminAuditLogs.$inferInsert;
