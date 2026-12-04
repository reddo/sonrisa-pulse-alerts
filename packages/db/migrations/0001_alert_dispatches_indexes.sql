-- ============================================================================
-- Migration: 0001_alert_dispatches_indexes.sql
-- Purpose:   Adds workspace history & deduplication-group foreign key indexes
--            on `alert_dispatches` to optimize GET /api/v1/rules/dispatches,
--            GET /api/v1/admin/outbox, and per-source CTR stats joins.
--
-- Production Note (per postgresql-best-practices):
--   When running zero-downtime migrations directly against a high-traffic live
--   table outside a transaction block, prefer `CREATE INDEX CONCURRENTLY`.
-- ============================================================================

CREATE INDEX IF NOT EXISTS "alert_dispatches_ws_created_idx"
  ON "alert_dispatches" ("workspace_id", "created_at");

CREATE INDEX IF NOT EXISTS "alert_dispatches_dedup_group_idx"
  ON "alert_dispatches" ("dedup_group_id");
