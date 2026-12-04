# Walkthrough — Skill Compliance Refactor, Reusable UI Architecture & `AGENTS.md`

## Overview

All packages and applications in **Sonrisa Pulse Alerts** have been audited against the 10 workspace skills in [.agents/skills](file:///Users/reddo/Work/sonrisa-pulse-alerts/.agents/skills), upgraded to comply with every skill rule, equipped with a standardized reusable component/helper/page-layout foundation and unit test suite, and documented in the root [AGENTS.md](file:///Users/reddo/Work/sonrisa-pulse-alerts/AGENTS.md).

---

## Changes Made

### 1. Infrastructure, Git & Node 24 Native TypeScript (`docker-development`, `node`)

- **[docker-compose.yml](file:///Users/reddo/Work/sonrisa-pulse-alerts/docker-compose.yml):** Pinned `postgres:16.8-alpine`, restricted host port binding to `127.0.0.1:${POSTGRES_PORT:-5432}:5432`, and added `start_period: 5s` to `healthcheck`.
- **[.dockerignore](file:///Users/reddo/Work/sonrisa-pulse-alerts/.dockerignore) & [.gitignore](file:///Users/reddo/Work/sonrisa-pulse-alerts/.gitignore):** Excluded `.env*`, keys, build artifacts, `node_modules`, `.pnpm-store/`, and `.history/`.
- **[tsconfig.base.json](file:///Users/reddo/Work/sonrisa-pulse-alerts/tsconfig.base.json) & Backend Scripts:** Enabled `isolatedModules: true`, `verbatimModuleSyntax: true`, and `rewriteRelativeImportExtensions: true`, converted backend relative imports to `.ts`, and replaced `tsx` with native Node 24 execution (`node --watch` / `node`).

### 2. Shared Zod 4 Contracts & Helpers (`zod`)

- Upgraded workspace packages to **Zod 4** (`zod@4.6.7`).
- Migrated all contracts in [packages/shared/src/](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/shared/src) to top-level Zod 4 formats (`z.uuid()`, `z.email()`, `z.url()`, `z.iso.datetime({ offset: true })`, `z.int()`), `{ error: '...' }`, and `.shape` / `.partial()` derivation on default-free base shapes ([rules.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/shared/src/rules.ts), [sources.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/shared/src/sources.ts)).
- Added HTTP query boundary schemas in [queries.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/shared/src/queries.ts) (`ListEventGroupsQuerySchema`, `ListCanonicalEventsQuerySchema`, `AdminStatsQuerySchema`, `AuditLogsQuerySchema`, `ListDispatchesQuerySchema`).
- Extracted single-purpose helpers into [parse-port.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/shared/src/helpers/parse-port.ts) and [expand-env-placeholders.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/shared/src/helpers/expand-env-placeholders.ts).

### 3. Drizzle ORM Relations, Transactions & PostgreSQL Hardening (`drizzle-orm-patterns`, `postgresql-best-practices`)

- **[schema.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/db/src/schema.ts):** Added full Drizzle `relations()` across all 13 tables, exported `$inferSelect` / `$inferInsert` row types (`CanonicalEventRow`, `DedupGroupRow`, `AlertRuleRow`, `AlertDispatchRow`, etc.), and added `(workspace_id, created_at)` and `(dedup_group_id)` indexes on `alert_dispatches` alongside migration [0001_alert_dispatches_indexes.sql](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/db/migrations/0001_alert_dispatches_indexes.sql).
- **[client.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/db/src/client.ts):** Added `DbTransaction` / `DbExecutor` types, `pg.Pool` connection/idle timeouts, and a `pool.on('error')` handler.
- **Transactional Integrity:** Wrapped multi-table writes in [pipeline.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/db/src/pipeline.ts) (`ingestAndEvaluateEvent`) and [dispatches.queries.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/db/src/queries/dispatches.queries.ts) (`reportDispatchDeliveryOutcome`) inside `db.transaction(async (tx) => ...)`.
- Relocated DB helpers into [packages/db/src/helpers/crypto.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/db/src/helpers/crypto.ts) and [packages/db/src/helpers/fingerprint.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/db/src/helpers/fingerprint.ts).

### 4. Express API Security, Shutdown & Helpers (`mindrally-express-typescript`, `node`)

- **[app.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/app.ts) & [server.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/server.ts):** Added `helmet()`, `express.urlencoded()`, `express-rate-limit`, [request-logger.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/middleware/request-logger.ts), [validate-request.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/middleware/validate-request.ts), `close-with-grace` HTTP draining before closing PostgreSQL, and `503 shutting_down` readiness reporting on `/api/v1/health`.
- Replaced parameter-property classes with functional factories (`createCookieManager` in [cookies.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/auth/cookies.ts), `createApiErrorHandler` in [error-handler.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/errors/error-handler.ts)), moved Express `Request` augmentation to [express.d.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/types/express.d.ts), added Zod 4 `z.flattenError` `fieldErrors` to [api-error.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/errors/api-error.ts), split helpers into `apps/api/src/helpers/*`, and wrapped session provisioning, rule destination updates, and all admin mutations + `auditAdminMutation` in `db.transaction()`.

### 5. Web Router/Query Integration, Reusable Layout Components, Helpers & Tests (`shadcn`, `react`, `tanstack-*`)

- Switched `@sonrisa/web` to `@tanstack/react-router` + `@tanstack/react-query` ([router.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/router.tsx), [query-client.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/lib/query-client.ts), [query-keys.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/lib/queries/query-keys.ts), [health.queries.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/lib/queries/health.queries.ts)).
- Fixed `shadcn` styling rules in `card.tsx` and `button.tsx` and added stock `Alert`, `Separator`, `Skeleton`, and `Toaster` primitives.
- Created frontend helpers in `apps/web/src/helpers/` ([cn.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/helpers/cn.ts), [api-client.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/helpers/api-client.ts), [format-label.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/helpers/format-label.ts)).
- Built 6 reusable layout/feedback components (1 file per component) with co-located `jsdom` + Testing Library unit tests (excluding stock `components/ui/*` primitives):
  - [AppShell.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/layout/AppShell.tsx)
  - [PageLayout.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/layout/PageLayout.tsx)
  - [PageSection.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/layout/PageSection.tsx)
  - [EmptyState.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/feedback/EmptyState.tsx)
  - [ErrorState.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/feedback/ErrorState.tsx)
  - [PageLoadingSkeleton.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/feedback/PageLoadingSkeleton.tsx)

### 6. Root Governance & Registry (`AGENTS.md`)

- Created [AGENTS.md](file:///Users/reddo/Work/sonrisa-pulse-alerts/AGENTS.md) documenting the skill activation matrix, `shadcn/ui`-first policy, custom component registry and testing policy, `helpers/` registry, canonical `AppShell -> PageLayout -> PageSection` page template, and cross-codebase anti-repetition guardrails.

---

## Verification Results

| Check | Command | Result |
| --- | --- | --- |
| TypeScript Build & Strict Typecheck (all 5 packages/apps) | `tsc` across `shared`, `db`, `api`, `workers`, `web` | **Passed (0 errors)** |
| Vite Production Bundle (`@sonrisa/web`) | `vite build` | **Passed** |
| Native Node 24 Type-Stripping Execution | `node --check apps/api/src/server.ts` & `node apps/workers/src/*/main.ts` | **Passed** |
| Docker Compose Validation | `docker compose config --quiet` | **Passed** |
| Full Monorepo Vitest Suite (including live PostgreSQL E2E + `jsdom` custom component tests) | `vitest run` | **13/13 test files passed (32/32 tests)** |
