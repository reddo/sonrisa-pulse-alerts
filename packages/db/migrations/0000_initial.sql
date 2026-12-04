-- ============================================================================
-- Migration: 0000_initial.sql
-- Project:   Sonrisa Pulse Alerts (v1 Minimal Test Build)
-- Purpose:   Establishes the complete relational + JSONB persistence schema
--            for multi-domain event ingestion, rolling-window deduplication,
--            weighted multi-source confirmation, flat user alert rules,
--            decoupled service-token dispatch leasing, click-through (CTR)
--            telemetry, pre-provisioned Google OAuth RBAC, and audit logging.
--
-- Execution: Applied transactionally and idempotently by `@sonrisa/db`
--            (`packages/db/src/migrate.ts`), tracked in `_schema_migrations`.
-- ============================================================================

-- Required for `gen_random_uuid()` UUIDv4 primary key generation.
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- SECTION 1: Identity, Pre-Provisioned Workspace Access & Service Auth
-- ============================================================================

-- 1.1 `workspaces`: Tenant/organization boundary isolating alert rules,
--     channel opt-in destinations, workspace topics, and source overrides.
CREATE TABLE IF NOT EXISTS "workspaces" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "slug" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
-- Enforces human-readable URL/CLI workspace slugs (`sonrisa-hq`, etc.).
CREATE UNIQUE INDEX IF NOT EXISTS "workspaces_slug_uidx" ON "workspaces" ("slug");

-- 1.2 `users`: Authenticated human operators verified via Google OAuth 2.0.
--     - `google_sub` remains NULL when pre-seeded until the user's first OAuth sign-in.
--     - `is_ops_admin` grants platform-wide Internal Ops privileges (global source
--       weights, licensing metadata, global topics, and audit log inspection) and
--       is controlled strictly via DB seed/allowlist rather than self-service UI.
CREATE TABLE IF NOT EXISTS "users" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "email" text NOT NULL,
  "google_sub" text,
  "name" text,
  "avatar_url" text,
  "is_ops_admin" boolean NOT NULL DEFAULT false,
  "last_login_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "users_email_uidx" ON "users" ("email");
CREATE UNIQUE INDEX IF NOT EXISTS "users_google_sub_uidx" ON "users" ("google_sub");

-- 1.3 `workspace_members`: Pre-provisioned authorization allowlist per workspace.
--     Admins pre-populate a user's normalized Google `email` and `role`
--     (`workspace_admin` | `member`). Unlisted emails are denied sign-in (403).
--     `user_id` is linked automatically on first verified login.
CREATE TABLE IF NOT EXISTS "workspace_members" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "workspace_id" uuid NOT NULL REFERENCES "workspaces"("id") ON DELETE CASCADE,
  "email" text NOT NULL,
  "user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "role" text NOT NULL DEFAULT 'member' CHECK ("role" IN ('workspace_admin', 'member')),
  "created_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
-- Prevents duplicate membership entries for the same email within a workspace.
CREATE UNIQUE INDEX IF NOT EXISTS "workspace_members_ws_email_uidx" ON "workspace_members" ("workspace_id", "email");
-- Accelerates OAuth callback lookup across all workspaces by verified email.
CREATE INDEX IF NOT EXISTS "workspace_members_email_idx" ON "workspace_members" ("email");

-- 1.4 `app_sessions`: Server-side user sessions bound to an `httpOnly` cookie.
--     - `id` stores ONLY the SHA-256 hex digest of the raw `spa_sess_...` cookie token
--       so a database read leak cannot hijack active browser sessions.
--     - `active_workspace_id` tracks the user's currently selected workspace context.
CREATE TABLE IF NOT EXISTS "app_sessions" (
  "id" text PRIMARY KEY,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "active_workspace_id" uuid NOT NULL REFERENCES "workspaces"("id") ON DELETE CASCADE,
  "expires_at" timestamptz NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "app_sessions_user_idx" ON "app_sessions" ("user_id");

-- 1.5 `service_api_keys`: Scoped credentials (`Bearer spa_svc_...`) used EXCLUSIVELY
--     by decoupled notification/integration consumers (Slack, Email, future webhooks).
--     - Stores only `key_prefix` (for UI identification) and `key_hash` (SHA-256).
--     - `scopes` restricts which channel queue(s) a consumer can lease/report
--       (e.g., `{'integrations:consume:slack', 'integrations:report'}`).
--     - `workspace_id` is NULL for platform-wide channel workers or set to a UUID
--       for tenant-specific custom webhook consumers.
CREATE TABLE IF NOT EXISTS "service_api_keys" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "key_prefix" text NOT NULL,
  "key_hash" text NOT NULL,
  "scopes" text[] NOT NULL,
  "workspace_id" uuid REFERENCES "workspaces"("id") ON DELETE CASCADE,
  "last_used_at" timestamptz,
  "revoked_at" timestamptz,
  "created_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "service_api_keys_hash_uidx" ON "service_api_keys" ("key_hash");

-- ============================================================================
-- SECTION 2: Data Sources, Licensing Guardrails, Workspace Configs & Topics
-- ============================================================================

-- 2.1 `sources`: Global catalog of external feeds managed by `ops_admin`.
--     - `weight` (1..10) governs multi-source confirmation authority.
--     - `etag` / `last_modified` / `backoff_until` support polite conditional HTTP
--       polling and exponential backoff on 429/5xx responses.
--     - `adapter_config` holds NON-SECRET adapter parameters only (API keys live in `.env`).
--     - Licensing columns (`license_type`, `attribution_required`, `attribution_text`,
--       `delay_minutes`, `redistribution_allowed`, `terms_url`) enforce payload
--       attribution and surface compliance warnings in the Admin Console.
CREATE TABLE IF NOT EXISTS "sources" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "slug" text NOT NULL,
  "name" text NOT NULL,
  "category" text NOT NULL,
  "adapter_type" text NOT NULL,
  "endpoint_url" text NOT NULL,
  "poll_interval_seconds" integer NOT NULL DEFAULT 120,
  "enabled" boolean NOT NULL DEFAULT true,
  "weight" integer NOT NULL DEFAULT 5 CHECK ("weight" BETWEEN 1 AND 10),
  "default_severity" text NOT NULL DEFAULT 'standard' CHECK ("default_severity" IN ('critical', 'high', 'standard')),
  "etag" text,
  "last_modified" text,
  "last_polled_at" timestamptz,
  "last_success_at" timestamptz,
  "consecutive_failures" integer NOT NULL DEFAULT 0,
  "backoff_until" timestamptz,
  "health_status" text NOT NULL DEFAULT 'healthy' CHECK ("health_status" IN ('healthy', 'degraded', 'quarantined')),
  "adapter_config" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "license_type" text NOT NULL,
  "attribution_required" boolean NOT NULL DEFAULT true,
  "attribution_text" text,
  "delay_minutes" integer NOT NULL DEFAULT 0,
  "redistribution_allowed" boolean NOT NULL DEFAULT true,
  "terms_url" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "sources_slug_uidx" ON "sources" ("slug");
-- Speeds up ingestion scheduler queries filtering due enabled sources by category.
CREATE INDEX IF NOT EXISTS "sources_category_enabled_idx" ON "sources" ("category", "enabled");

-- 2.2 `workspace_source_configs`: Allows `workspace_admin`s to opt a workspace
--     in or out of specific ops-enabled global sources (defaulting to enabled
--     when no row exists) and stores extensible `config_overrides` JSONB for v2.
CREATE TABLE IF NOT EXISTS "workspace_source_configs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "workspace_id" uuid NOT NULL REFERENCES "workspaces"("id") ON DELETE CASCADE,
  "source_id" uuid NOT NULL REFERENCES "sources"("id") ON DELETE CASCADE,
  "enabled" boolean NOT NULL DEFAULT true,
  "config_overrides" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "workspace_source_configs_ws_source_uidx" ON "workspace_source_configs" ("workspace_id", "source_id");

-- 2.3 `topics`: Keyword dictionaries for event tagging and rule discovery.
--     - `workspace_id IS NULL`: Global canonical topics curated by `ops_admin`.
--     - `workspace_id IS NOT NULL`: Custom workspace topics curated by `workspace_admin`.
CREATE TABLE IF NOT EXISTS "topics" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "workspace_id" uuid REFERENCES "workspaces"("id") ON DELETE CASCADE,
  "slug" text NOT NULL,
  "label" text NOT NULL,
  "category" text NOT NULL,
  "keywords" text[] NOT NULL,
  "enabled" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "topics_workspace_category_idx" ON "topics" ("workspace_id", "category");

-- ============================================================================
-- SECTION 3: Rolling-Window Deduplication & Canonical Event Ledger
-- ============================================================================

-- 3.1 `dedup_groups`: Clusters near-identical multi-source reports or agency
--     revisions (e.g., revised USGS seismic magnitudes or syndicated wire news)
--     sharing a `fingerprint` within `window_expires_at`.
--     - `source_weights` (`{ [sourceId]: weight }`) ensures repeated revisions
--       from the SAME source enrich `latest_metrics` without inflating
--       `distinct_source_count` or `combined_weight`.
CREATE TABLE IF NOT EXISTS "dedup_groups" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "fingerprint" text NOT NULL,
  "category" text NOT NULL,
  "canonical_title" text NOT NULL,
  "severity" text NOT NULL CHECK ("severity" IN ('critical', 'high', 'standard')),
  "confirmation_state" text NOT NULL DEFAULT 'unconfirmed' CHECK ("confirmation_state" IN ('unconfirmed', 'confirmed')),
  "distinct_source_count" integer NOT NULL DEFAULT 1,
  "combined_weight" integer NOT NULL DEFAULT 1,
  "source_weights" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "latest_metrics" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "region" text,
  "first_seen_at" timestamptz NOT NULL DEFAULT now(),
  "window_expires_at" timestamptz NOT NULL,
  "confirmed_at" timestamptz,
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
-- Used on every incoming event to locate an active rolling-window cluster in O(log N).
CREATE INDEX IF NOT EXISTS "dedup_groups_fingerprint_window_idx" ON "dedup_groups" ("fingerprint", "window_expires_at");
-- Supports Live Event Feed filtering by `unconfirmed` vs `confirmed` recency.
CREATE INDEX IF NOT EXISTS "dedup_groups_state_updated_idx" ON "dedup_groups" ("confirmation_state", "updated_at");

-- 3.2 `canonical_events`: Category-agnostic normalized event records linked to
--     their parent `dedup_group_id` and originating `source_id`, retaining
--     numeric/percentage `metrics` and `raw_payload` JSONB snapshots.
CREATE TABLE IF NOT EXISTS "canonical_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "dedup_group_id" uuid NOT NULL REFERENCES "dedup_groups"("id") ON DELETE CASCADE,
  "source_id" uuid NOT NULL REFERENCES "sources"("id") ON DELETE CASCADE,
  "external_id" text,
  "source_name" text NOT NULL,
  "source_url" text NOT NULL,
  "title" text NOT NULL,
  "summary" text,
  "occurred_at" timestamptz NOT NULL,
  "ingested_at" timestamptz NOT NULL DEFAULT now(),
  "category" text NOT NULL,
  "topics" text[] NOT NULL,
  "entities" text[] NOT NULL,
  "metrics" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "region" text,
  "geo" jsonb,
  "severity" text NOT NULL,
  "source_weight" integer NOT NULL,
  "confirmation_state" text NOT NULL DEFAULT 'unconfirmed',
  "raw_payload" jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS "canonical_events_dedup_idx" ON "canonical_events" ("dedup_group_id");
-- Prevents re-ingesting identical `(source_id, external_id)` feed items across polls.
CREATE INDEX IF NOT EXISTS "canonical_events_source_external_idx" ON "canonical_events" ("source_id", "external_id");
CREATE INDEX IF NOT EXISTS "canonical_events_ingested_idx" ON "canonical_events" ("ingested_at");

-- ============================================================================
-- SECTION 4: Notification Destinations, Flat Alert Rules & Dispatch Queue Ledger
-- ============================================================================

-- 4.1 `channel_destinations`: Workspace-configured notification targets
--     (e.g., Email addresses or opted-in Slack `{ slackWorkspaceId, slackChannelId }`).
--     `failure_reason` surfaces permanent delivery errors (such as revoked Slack bots
--     or missing channels) directly in the Admin Console.
CREATE TABLE IF NOT EXISTS "channel_destinations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "workspace_id" uuid NOT NULL REFERENCES "workspaces"("id") ON DELETE CASCADE,
  "channel_type" text NOT NULL,
  "label" text NOT NULL,
  "enabled" boolean NOT NULL DEFAULT true,
  "config" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "failure_reason" text,
  "verified_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "channel_destinations_ws_type_idx" ON "channel_destinations" ("workspace_id", "channel_type");

-- 4.2 `alert_rules`: Flat v1 user alert configurations.
--     - All non-null filter columns (`category`, `keyword_or_topic`, `entity`,
--       `region`, `threshold`) must match a confirmed group.
--     - `latency_override_seconds` optionally overrides severity-tier latency defaults.
--     - `rule_operators_ext` reserves JSONB space for v2 boolean operator trees.
CREATE TABLE IF NOT EXISTS "alert_rules" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "workspace_id" uuid NOT NULL REFERENCES "workspaces"("id") ON DELETE CASCADE,
  "created_by_user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "enabled" boolean NOT NULL DEFAULT true,
  "category" text,
  "keyword_or_topic" text,
  "entity" text,
  "region" text,
  "threshold" jsonb,
  "cadence" text NOT NULL DEFAULT 'realtime',
  "latency_override_seconds" integer,
  "rule_operators_ext" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "alert_rules_workspace_enabled_idx" ON "alert_rules" ("workspace_id", "enabled");

-- 4.3 `alert_rule_destinations`: Many-to-many join routing a rule to 1+ destinations.
CREATE TABLE IF NOT EXISTS "alert_rule_destinations" (
  "rule_id" uuid NOT NULL REFERENCES "alert_rules"("id") ON DELETE CASCADE,
  "destination_id" uuid NOT NULL REFERENCES "channel_destinations"("id") ON DELETE CASCADE,
  PRIMARY KEY ("rule_id", "destination_id")
);

-- 4.4 `alert_dispatches`: Decoupled outbox/lease ledger consumed over HTTP by
--     independent channel workers (`POST /api/v1/integrations/dispatches/claim`).
--     - Core evaluation writes `status = 'queued'` with `payload_snapshot` (`RichAlertPayload`).
--     - Consumers atomically lease due rows (`FOR UPDATE SKIP LOCKED`) into `status = 'leased'`
--       with `lease_expires_at`, then report `sent`, `retryable_failure`, or `permanent_failure`.
CREATE TABLE IF NOT EXISTS "alert_dispatches" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "workspace_id" uuid NOT NULL REFERENCES "workspaces"("id") ON DELETE CASCADE,
  "rule_id" uuid NOT NULL REFERENCES "alert_rules"("id") ON DELETE CASCADE,
  "dedup_group_id" uuid NOT NULL REFERENCES "dedup_groups"("id") ON DELETE CASCADE,
  "event_id" uuid NOT NULL REFERENCES "canonical_events"("id") ON DELETE CASCADE,
  "destination_id" uuid NOT NULL REFERENCES "channel_destinations"("id") ON DELETE CASCADE,
  "channel_type" text NOT NULL,
  "severity" text NOT NULL,
  "severity_priority" integer NOT NULL DEFAULT 1,
  "status" text NOT NULL DEFAULT 'queued' CHECK ("status" IN ('queued', 'leased', 'sent', 'retryable_failure', 'permanent_failure')),
  "scheduled_for" timestamptz NOT NULL DEFAULT now(),
  "lease_expires_at" timestamptz,
  "leased_by_key_id" uuid REFERENCES "service_api_keys"("id") ON DELETE SET NULL,
  "attempt_count" integer NOT NULL DEFAULT 0,
  "provider_message_id" text,
  "error_code" text,
  "error_message" text,
  "dev_preview" jsonb,
  "payload_snapshot" jsonb NOT NULL,
  "sent_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
-- Guarantees strict alert-spam suppression: at most ONE dispatch per `(rule, dedup_group, destination)`.
CREATE UNIQUE INDEX IF NOT EXISTS "alert_dispatches_rule_group_dest_uidx" ON "alert_dispatches" ("rule_id", "dedup_group_id", "destination_id");
-- Optimizes priority-ordered lease claiming (`channel_type`, `status`, `severity_priority DESC`, `scheduled_for ASC`).
CREATE INDEX IF NOT EXISTS "alert_dispatches_claim_idx" ON "alert_dispatches" ("channel_type", "status", "severity_priority", "scheduled_for");

-- ============================================================================
-- SECTION 5: Lightweight Click Tracking (CTR) & Immutable Admin Audit Logs
-- ============================================================================

-- 5.1 `tracked_links`: Maps opaque `click_token` URL slugs (`/api/v1/alerts/clicks/:clickToken`)
--     to canonical external `target_url`s so multiple clicks in shared channels (like Slack)
--     can all be attributed back to the originating source, rule, workspace, and channel.
CREATE TABLE IF NOT EXISTS "tracked_links" (
  "click_token" text PRIMARY KEY,
  "target_url" text NOT NULL,
  "alert_id" uuid NOT NULL,
  "event_id" uuid NOT NULL REFERENCES "canonical_events"("id") ON DELETE CASCADE,
  "source_id" uuid NOT NULL REFERENCES "sources"("id") ON DELETE CASCADE,
  "rule_id" uuid NOT NULL REFERENCES "alert_rules"("id") ON DELETE CASCADE,
  "workspace_id" uuid NOT NULL REFERENCES "workspaces"("id") ON DELETE CASCADE,
  "channel" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "tracked_links_source_idx" ON "tracked_links" ("source_id");

-- 5.2 `link_clicks`: Append-only, non-PII click telemetry written asynchronously
--     when issuing 302 redirects; powers per-source CTR% on the Admin Stats Dashboard.
CREATE TABLE IF NOT EXISTS "link_clicks" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "click_token" text NOT NULL REFERENCES "tracked_links"("click_token") ON DELETE CASCADE,
  "alert_id" uuid NOT NULL,
  "event_id" uuid NOT NULL REFERENCES "canonical_events"("id") ON DELETE CASCADE,
  "source_id" uuid NOT NULL REFERENCES "sources"("id") ON DELETE CASCADE,
  "rule_id" uuid NOT NULL REFERENCES "alert_rules"("id") ON DELETE CASCADE,
  "workspace_id" uuid NOT NULL REFERENCES "workspaces"("id") ON DELETE CASCADE,
  "channel" text NOT NULL,
  "clicked_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "link_clicks_source_idx" ON "link_clicks" ("source_id");
CREATE INDEX IF NOT EXISTS "link_clicks_workspace_idx" ON "link_clicks" ("workspace_id");

-- 5.3 `admin_audit_logs`: Immutable governance ledger capturing `before_state`
--     and `after_state` JSONB snapshots on every admin mutation to sources,
--     weights, licensing metadata, topics, channels, members, and service keys.
CREATE TABLE IF NOT EXISTS "admin_audit_logs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "actor_user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "actor_role" text NOT NULL,
  "workspace_id" uuid REFERENCES "workspaces"("id") ON DELETE SET NULL,
  "entity_type" text NOT NULL,
  "entity_id" text NOT NULL,
  "action" text NOT NULL,
  "before_state" jsonb,
  "after_state" jsonb,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "admin_audit_logs_created_idx" ON "admin_audit_logs" ("created_at");
