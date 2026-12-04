# Skill Compliance Refactor, Reusable UI Architecture & `AGENTS.md` Plan

## Goal Description

Audit the entire **Sonrisa Pulse Alerts** monorepo against all 10 workspace skills in [.agents/skills](file:///Users/reddo/Work/sonrisa-pulse-alerts/.agents/skills), remediate every compliance gap across infrastructure, database, backend, shared contracts, and frontend, establish a strict anti-repetition component/helper/page-layout architecture with automated tests for all custom components, and author a root `AGENTS.md` governance file that keeps future human and agent contributions consistent.

```mermaid
flowchart TB
  subgraph Gov["Root Governance (AGENTS.md)"]
    SK["Skill Routing Table\n(.agents/skills/*)"]
    CR["Component & shadcn Registry\n(1 file per component + custom tests)"]
    HR["Helper Functions Registry\n(helpers/ folders, 1 file per helper)"]
    PL["Standard Page Layout Contract\n(AppShell -> PageLayout -> PageSection)"]
    DRY["Anti-Repetition Guardrails\n(Zod 4 contracts · queryOptions · ApiError · RuntimeEnv)"]
  end

  subgraph Shared["packages/shared (Zod 4 + Node 24 TS)"]
    Z4["Zod 4 Schemas & Derived Variants\n(z.uuid, z.email, z.iso.datetime, .shape/.partial)"]
    SHH["src/helpers/*\n(parse-port, expand-env-placeholders)"]
  end

  subgraph DB["packages/db (Drizzle + PG 16)"]
    REL["schema.ts + relations() + $inferSelect/$inferInsert"]
    TX["Transactional Pipeline & Dispatch Outcome Writes"]
    IDX["0001 Migration: alert_dispatches Indexes & Pool Error Handler"]
    DBH["src/helpers/* (crypto, fingerprint)"]
  end

  subgraph API["apps/api (Express + Node 24)"]
    MW["helmet + rateLimit + requestLogger + validateRequest"]
    FN["Functional Cookie/Error Factories + close-with-grace"]
    APITX["Atomic Admin Mutation + Audit Log Transactions"]
    APIH["src/helpers/* (async-handler, parse-with-schema, pagination)"]
  end

  subgraph Web["apps/web (React + TanStack Router/Query + shadcn/ui)"]
    RTR["TanStack Router + QueryClient Context + queryOptions Factories"]
    CMP["Custom Layout & Feedback Components\n(AppShell, PageLayout, PageSection, EmptyState, ErrorState, PageLoadingSkeleton)"]
    WEBH["src/helpers/* (cn, api-client, format-label)"]
    TST["Vitest + jsdom + Testing Library\n(Tests for all custom components & helpers)"]
  end

  Gov -.->|"Enforces conventions"| Shared & DB & API & Web
  Shared --> DB & API & Web
  DB --> API
  API <--> Web
```

---

## User Review Required

> [!IMPORTANT]
> **Aligned Architectural Decisions:**
> 1. **Router (`tanstack-integration-best-practices`):** Replace unused `react-router-dom` in `@sonrisa/web` with `@tanstack/react-router`, passing `QueryClient` via `createRootRouteWithContext` with `defaultPreload: 'intent'` and `defaultPreloadStaleTime: 0`.
> 2. **Validation (`zod` v4):** Upgrade `zod` to `^4.x` across workspace packages and migrate all schemas to Zod 4 top-level formats (`z.uuid()`, `z.email()`, `z.url()`, `z.iso.datetime()`), `z.int()`, `{ error: ... }`, `z.flattenError()`, and DRY `.shape` / `.partial()` derivation.
> 3. **Runtime (`node` v24 type-stripping):** Configure `verbatimModuleSyntax: true`, `isolatedModules: true`, `allowImportingTsExtensions: true`, and `rewriteRelativeImportExtensions: true`; convert relative backend imports from `.js` to `.ts`; replace `tsx` dev scripts with native `node --watch` / `node`; remove TS constructor parameter properties and runtime `namespace` blocks; and wire `close-with-grace` in `apps/api/src/server.ts`.
> 4. **Frontend Scope & Testing Policy:** Scaffold the reusable page layout & feedback components (`AppShell`, `PageLayout`, `PageSection`, `EmptyState`, `ErrorState`, `PageLoadingSkeleton`) and `helpers/` modules now—without prematurely building Step 3 feature screens—and write Vitest + Testing Library unit tests **only for custom components and helpers** (not stock `src/components/ui/*` shadcn primitives).

> [!NOTE]
> **Gated Roadmap Compatibility:** `apps/workers` entrypoints remain Step 4/5 scaffolds, updated solely for Node 24 native `.ts` execution and `zod@^4.x` compatibility so we respect the step-by-step build plan in `docs/plans/implementation_plan_v1.1.md`.

---

## Summary of Audit Findings Against `.agents/skills`

| Skill | Current Non-Compliance Found in Codebase | Planned Fix |
|---|---|---|
| `docker-development` | [docker-compose.yml](file:///Users/reddo/Work/sonrisa-pulse-alerts/docker-compose.yml) binds `0.0.0.0:5432` instead of `127.0.0.1`, lacks `start_period` on `healthcheck`, uses floating `16-alpine`, and repo has no `.dockerignore` (plus `.pnpm-store`/`.history` unignored in `.gitignore`). | Bind `127.0.0.1`, add `start_period: 5s`, pin `postgres:16.8-alpine`, create `.dockerignore`, and update `.gitignore`. |
| `node` | Backend packages use `tsx` instead of Node 24 type-stripping; [cookies.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/auth/cookies.ts#L13) and [error-handler.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/errors/error-handler.ts#L14-L15) use constructor parameter properties; [context.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/context.ts#L35) uses runtime `namespace Express`; [server.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/server.ts#L30) calls `server.close()` without awaiting before closing `pg.Pool`; [api-e2e.test.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/test/api-e2e.test.ts#L36-L45) leaks failed probe pool. | Enable native Node 24 type-stripping (`node --watch`, `.ts` imports + `rewriteRelativeImportExtensions`, `verbatimModuleSyntax`), convert classes to factory functions, move Express augmentation to `src/types/express.d.ts`, use `close-with-grace` + readiness flag, preserve `Error.cause`, and close failed test probe pools. |
| `zod` | Uses `zod@^3.24.2` deprecated method formats (`z.string().uuid()`, `.email()`, `.datetime()`), `{ message }` instead of `{ error }`, duplicates fields across `CreateAlertRuleInputSchema` and `UpdateAlertRuleInputSchema` ([rules.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/shared/src/rules.ts#L52-L90)), duplicates `channelType` schema in [channels.admin.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/routes/admin/channels.admin.ts#L19), and skips Zod validation on `req.query` (`?sourceId=bad` causes PG `22P02` 500 in [events.routes.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/routes/events.routes.ts#L98-L100)). | Upgrade to `zod@^4.x`, migrate all schemas to Zod 4 APIs, derive partial/extended schemas via `.shape` and `.partial()`, format errors with `z.flattenError()`, and validate `req.query`/`req.params`/`req.body` at Express boundaries. |
| `drizzle-orm-patterns` & `postgresql-best-practices` | [schema.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/db/src/schema.ts) defines zero `relations()` and exports no `$inferSelect`/`$inferInsert` row types; multi-step writes in [pipeline.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/db/src/pipeline.ts), [dispatches.queries.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/db/src/queries/dispatches.queries.ts#L149-L231), [session.service.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/auth/session.service.ts#L57-L154), [rules-crud.routes.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/routes/rules/rules-crud.routes.ts), and admin + audit routes run outside `db.transaction()`; `alert_dispatches` lacks `(workspace_id, created_at)` and `(dedup_group_id)` indexes; [client.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/db/src/client.ts) lacks `pool.on('error')` and timeouts. | Add full `relations()` + exported row types in `schema.ts`, wrap multi-table mutations and audit logs in `db.transaction()`, add `0001_alert_dispatches_indexes.sql` migration, and configure `pg.Pool` timeouts + error listener. |
| `mindrally-express-typescript` | [app.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/app.ts) lacks `helmet`, `express-rate-limit`, `express.urlencoded`, `requestLogger`, and reusable `validateRequest` middleware; uses OOP utility classes where functional modules are preferred. | Add `helmet`, `express-rate-limit`, `express.urlencoded`, `requestLogger`, `validateRequest`, and functional factories. |
| `shadcn` | [App.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/App.tsx#L12-L19) uses `h-5 w-5` (violates `size-*`) and `space-y-4` (violates `flex flex-col gap-*`); [card.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/ui/card.tsx#L17) uses `space-y-1.5` and omits `CardFooter`; [button.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/ui/button.tsx#L22) uses `h-9 w-9` and lacks `[&_svg]:size-4` CSS icon handling. | Fix `card.tsx` (add `CardFooter`, `gap-1.5`) and `button.tsx` (`size-9`, SVG CSS rules), add `alert.tsx`, `separator.tsx`, `skeleton.tsx`, `sonner.tsx`, and replace `App.tsx` with `shadcn`-compliant layout components. |
| `react`, `tanstack-query-best-practices`, `tanstack-integration-best-practices` | `QueryClientProvider`, query key factories, `queryOptions`, error boundaries, and router context are unconfigured; [apps/web/vitest.config.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/vitest.config.ts) uses `environment: 'node'` and excludes `.tsx` tests. | Wire `@tanstack/react-router` + `QueryClient` context (`defaultPreloadStaleTime: 0`), `queryOptions` factories, `QueryErrorResetBoundary`, and `jsdom` + Testing Library tests for all custom components and helpers. |

---

## Proposed Changes

### 1. Docker, Git & Monorepo TypeScript Configuration

#### [MODIFY] [docker-compose.yml](file:///Users/reddo/Work/sonrisa-pulse-alerts/docker-compose.yml)
- Pin `postgres:16.8-alpine`, bind host port strictly to `127.0.0.1`, and add `start_period: 5s` to `healthcheck`:
```yaml
services:
  postgres:
    image: postgres:16.8-alpine
    container_name: sonrisa-pulse-postgres
    restart: unless-stopped
    environment:
      POSTGRES_USER: ${POSTGRES_USER:-sonrisa}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-sonrisa_dev}
      POSTGRES_DB: ${POSTGRES_DB:-sonrisa_pulse}
    ports:
      - "127.0.0.1:${POSTGRES_PORT:-5432}:5432"
    volumes:
      - sonrisa_pgdata:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${POSTGRES_USER:-sonrisa} -d ${POSTGRES_DB:-sonrisa_pulse}"]
      interval: 5s
      timeout: 5s
      start_period: 5s
      retries: 10
```

#### [NEW] [.dockerignore](file:///Users/reddo/Work/sonrisa-pulse-alerts/.dockerignore)
- Exclude `.git`, `.history`, `.pnpm-store`, `node_modules`, `dist`, `coverage`, `logs`, `.env*`, `*.pem`, `*.key`, `*.log`, and `.agents`.

#### [MODIFY] [.gitignore](file:///Users/reddo/Work/sonrisa-pulse-alerts/.gitignore)
- Add `.pnpm-store/` and `.history/` so local package store caches and editor history snapshots are never tracked.

#### [MODIFY] [tsconfig.base.json](file:///Users/reddo/Work/sonrisa-pulse-alerts/tsconfig.base.json)
- Add Node 24 type-stripping + `tsc` build options:
  - `"isolatedModules": true`
  - `"verbatimModuleSyntax": true`
  - `"allowImportingTsExtensions": true`
  - `"rewriteRelativeImportExtensions": true`

---

### 2. Shared Contracts & Helpers (`packages/shared`)

#### [MODIFY] [package.json](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/shared/package.json)
- Upgrade `"zod"` dependency to `"^4.3.6"`.

#### [NEW] [parse-port.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/shared/src/helpers/parse-port.ts)
#### [NEW] [expand-env-placeholders.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/shared/src/helpers/expand-env-placeholders.ts)
- Extract pure environment helpers from `env.ts` into dedicated single-purpose files inside `packages/shared/src/helpers/` and re-export from `env.ts` / `index.ts`.

#### [MODIFY] [events.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/shared/src/events.ts)
#### [MODIFY] [rules.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/shared/src/rules.ts)
#### [MODIFY] [sources.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/shared/src/sources.ts)
#### [MODIFY] [channels.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/shared/src/channels.ts)
#### [MODIFY] [auth.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/shared/src/auth.ts)
#### [MODIFY] [admin.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/shared/src/admin.ts)
#### [MODIFY] [env.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/shared/src/env.ts)
#### [MODIFY] [index.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/shared/src/index.ts)
- Switch relative imports from `.js` to `.ts`.
- Migrate all schemas to Zod 4 APIs:
  - `z.uuid()`, `z.email()`, `z.url()`, `z.iso.datetime()`, `z.int()`.
  - Normalized email input: `z.string().trim().toLowerCase().pipe(z.email())`.
  - Replace `{ message: '...' }` with `{ error: '...' }`.
  - In `rules.ts`: define unrefined `AlertRuleMutableFieldsSchema` once, derive `CreateAlertRuleInputSchema` (with defaults + `.refine(..., { error: '...' })`) and `UpdateAlertRuleInputSchema` (via `.partial()` without defaults) so fields are never duplicated.
  - In `sources.ts`: replace `.extend({...})` with `z.object({ ...SourceLicensingSchema.shape, ... })` (`perf-extend-spread`).
- Add shared HTTP query boundary schemas (`PaginationLimitSchema`, `ListEventGroupsQuerySchema`, `ListCanonicalEventsQuerySchema`, `AdminStatsQuerySchema`) in a new [queries.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/shared/src/queries.ts) contract module so both `@sonrisa/api` and `@sonrisa/web` share query parameter types!

#### [MODIFY] [contracts.test.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/shared/test/contracts.test.ts)
- Expand tests to cover Zod 4 schema validation, derived `UpdateAlertRuleInputSchema`, query boundary schemas, and extracted `helpers/` functions (`parsePort`, `expandEnvPlaceholders`).

---

### 3. Database Schema, Relations, Transactions & Helpers (`packages/db`)

#### [MODIFY] [package.json](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/db/package.json)
- Replace `tsx` in scripts with native Node 24 (`"db:migrate": "node src/migrate.ts"`, `"db:seed": "node src/seed.ts"`), removing `tsx` devDependency.

#### [NEW] [crypto.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/db/src/helpers/crypto.ts)
#### [NEW] [fingerprint.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/db/src/helpers/fingerprint.ts)
#### [DELETE] [crypto.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/db/src/crypto.ts)
#### [DELETE] [fingerprint.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/db/src/fingerprint.ts)
- Relocate pure cryptographic and deduplication-fingerprinting helpers into `packages/db/src/helpers/` (one domain helper file per responsibility, re-exported cleanly from `packages/db/src/index.ts`).

#### [MODIFY] [schema.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/db/src/schema.ts)
- Add missing indexes on `alertDispatches`:
  - `index('alert_dispatches_ws_created_idx').on(t.workspaceId, t.createdAt)`
  - `index('alert_dispatches_dedup_group_idx').on(t.dedupGroupId)`
- Define complete Drizzle `relations()` for all 13 tables (`workspacesRelations`, `usersRelations`, `workspaceMembersRelations`, `appSessionsRelations`, `serviceApiKeysRelations`, `sourcesRelations`, `workspaceSourceConfigsRelations`, `topicsRelations`, `dedupGroupsRelations`, `canonicalEventsRelations`, `channelDestinationsRelations`, `alertRulesRelations`, `alertRuleDestinationsRelations`, `alertDispatchesRelations`, `trackedLinksRelations`, `linkClicksRelations`, `adminAuditLogsRelations`).
- Export named `$inferSelect` and `$inferInsert` types for every table (e.g., `WorkspaceRow`, `NewWorkspaceRow`, `CanonicalEventRow`, `DedupGroupRow`, `AlertRuleRow`, `AlertDispatchRow`, `ChannelDestinationRow`, etc.).

#### [NEW] [0001_alert_dispatches_indexes.sql](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/db/migrations/0001_alert_dispatches_indexes.sql)
- Add idempotent `CREATE INDEX IF NOT EXISTS` statements for `alert_dispatches_ws_created_idx` and `alert_dispatches_dedup_group_idx` (with production `CONCURRENTLY` guidance noted in header comments per `postgresql-best-practices`).

#### [MODIFY] [client.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/db/src/client.ts)
- Export `DbTransaction` / `DbExecutor = DbClient | DbTransaction` type so services and `recordAdminAuditLog` accept either `db` or `tx` seamlessly.
- Configure `idleTimeoutMillis: 30_000`, `connectionTimeoutMillis: 5_000`, and attach `pool.on('error', (err) => console.error('[@sonrisa/db] Idle pg pool client error:', err))` to prevent uncaught EventEmitter crashes.

#### [MODIFY] [pipeline.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/db/src/pipeline.ts)
#### [MODIFY] [dispatches.queries.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/db/src/queries/dispatches.queries.ts)
#### [MODIFY] [audit.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/db/src/audit.ts)
- Wrap `ingestAndEvaluateEvent` and `reportDispatchDeliveryOutcome` in `db.transaction(async (tx) => ...)` so multi-table writes (`dedup_groups`, `canonical_events`, `tracked_links`, `alert_dispatches`, `channel_destinations`) succeed or roll back atomically.
- Update `recordAdminAuditLog` to accept `DbExecutor` (`db` or `tx`) and use exported row types instead of inline `typeof ...$inferSelect`.
- Convert all relative `.js` imports across `packages/db/src/**/*.ts` and `test/*.ts` to `.ts`.

---

### 4. Backend Express API & Workers (`apps/api` & `apps/workers`)

#### [MODIFY] [package.json](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/package.json)
#### [MODIFY] [package.json](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/workers/package.json)
- Upgrade `zod` to `"^4.3.6"`.
- Add `helmet`, `express-rate-limit`, and `close-with-grace` to `@sonrisa/api`.
- Replace `tsx watch ...` with native Node 24 `"dev": "node --watch src/server.ts"` (and `node --watch src/.../main.ts` in `@sonrisa/workers`), removing `tsx`.

#### [NEW] [express.d.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/types/express.d.ts)
#### [MODIFY] [context.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/context.ts)
- Move `declare global { namespace Express { interface Request { ... } } }` out of executable `context.ts` into `src/types/express.d.ts` (satisfying both `node` type-stripping and `mindrally-express-typescript`).

#### [MODIFY] [cookies.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/auth/cookies.ts)
#### [MODIFY] [error-handler.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/errors/error-handler.ts)
#### [MODIFY] [api-error.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/errors/api-error.ts)
- Replace `CookieManager` and `ApiErrorHandler` classes (which used banned constructor parameter properties) with functional factory modules `createCookieManager(runtimeEnv): CookieManager` and `createApiErrorHandler(runtimeEnv, logger): ApiErrorHandler`.
- Enhance `ApiError` to support `{ cause?: unknown }` chaining and include Zod 4 `z.flattenError(zodError)` (`fieldErrors` / `formErrors`) in `ApiError.validation(...)`.

#### [NEW] [request-logger.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/middleware/request-logger.ts)
#### [NEW] [validate-request.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/middleware/validate-request.ts)
- Add structured request duration logging middleware (quiet by default in `test` unless injected logger is provided) and reusable Zod `validateRequest({ body, query, params })` middleware per `mindrally-express-typescript`.

#### [NEW] [async-handler.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/helpers/async-handler.ts)
#### [NEW] [parse-with-schema.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/helpers/parse-with-schema.ts)
#### [NEW] [http-params.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/helpers/http-params.ts)
#### [NEW] [audit-admin-mutation.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/helpers/audit-admin-mutation.ts)
#### [DELETE] [route-helpers.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/http/route-helpers.ts)
- Split monolithic `http/route-helpers.ts` into dedicated single-responsibility helper modules inside `apps/api/src/helpers/`.

#### [MODIFY] [app.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/app.ts)
#### [MODIFY] [server.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/server.ts)
- Mount `helmet()`, `cors(...)`, `express.json({ limit: '1mb' })`, `express.urlencoded({ extended: true })`, `cookieParser()`, `requestLogger`, and `/api` `rateLimit(...)` (configurable/skippable in tests).
- Wire `isShuttingDown` state into `/api/v1/health` (`503 { status: 'shutting_down' }`) and use `close-with-grace` in `server.ts` to drain in-flight HTTP requests before awaiting `dbConn.close()`.

#### [MODIFY] Route & Service Modules (`apps/api/src/auth/*`, `apps/api/src/routes/**/*`, `apps/api/src/integrations/*`)
- Convert relative imports to `.ts`.
- Wrap multi-step writes in `db.transaction(async (tx) => ...)`:
  - `provisionSessionForVerifiedIdentity` (`session.service.ts`)
  - Rule creation/update + `replaceRuleDestinations` (`rules-crud.routes.ts` & `rules.service.ts`)
  - Admin create/update/delete + `auditAdminMutation(tx, ...)` (`channels.admin.ts`, `members.admin.ts`, `service-keys.admin.ts`, `sources.admin.ts`, `topics.admin.ts`).
- Validate query parameters with `ListEventGroupsQuerySchema`, `ListCanonicalEventsQuerySchema`, `AdminStatsQuerySchema`, and `PaginationQuerySchema` (fixing unvalidated UUID `sourceId` in `GET /api/v1/events`), and reuse `ChannelTypeSchema` in `channels.admin.ts`.

#### [MODIFY] [auth-and-scopes.test.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/test/auth-and-scopes.test.ts)
#### [MODIFY] [health.test.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/test/health.test.ts)
#### [MODIFY] [api-e2e.test.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/test/api-e2e.test.ts)
- Update tests for `createCookieManager` / `createApiErrorHandler`, Zod 4 `z.email()` + `fieldErrors`, query validation, shutdown readiness state, and clean `probe.close()` teardown when Postgres is offline.

---

### 5. Frontend Architecture, Reusable Components, Helpers & Tests (`apps/web`)

#### [MODIFY] [package.json](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/package.json)
- Remove `react-router-dom`.
- Add `@tanstack/react-router` and `zod` (`^4.3.6`).
- Add test devDependencies: `jsdom`, `@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`.

#### [MODIFY] [card.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/ui/card.tsx)
#### [MODIFY] [button.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/ui/button.tsx)
#### [NEW] [separator.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/ui/separator.tsx)
#### [NEW] [skeleton.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/ui/skeleton.tsx)
#### [NEW] [alert.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/ui/alert.tsx)
#### [NEW] [sonner.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/ui/sonner.tsx)
- Bring stock `shadcn/ui` primitives into strict compliance with `.agents/skills/shadcn`:
  - `card.tsx`: replace `space-y-1.5` with `gap-1.5` and export `CardFooter`.
  - `button.tsx`: use `size-9` for `icon` size and add `[&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0` so `<Icon data-icon="inline-start" />` requires zero manual sizing classes.
  - Add `Separator`, `Skeleton`, `Alert` (`AlertTitle`, `AlertDescription`), and `Toaster` (`sonner` wrapper) using the already-installed `@radix-ui/react-separator` and `sonner` packages.

#### [NEW] Frontend Helpers (`apps/web/src/helpers/` — 1 helper per file)
- [cn.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/helpers/cn.ts): `cn(...inputs)` class merge helper (re-exported from `src/lib/utils.ts` so `shadcn` CLI compatibility via `components.json` is preserved).
- [api-client.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/helpers/api-client.ts): `fetchApiJson<T>(path, init)` + `ApiClientError` handling `credentials: 'include'`, JSON content-type, and structured API error codes/messages.
- [format-label.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/helpers/format-label.ts): `formatIdentifierLabel(value)` converting `breaking_news` → `Breaking News` consistently across badges, filters, and tables.

#### [NEW] TanStack Query + TanStack Router Setup (`apps/web/src/lib/` & `apps/web/src/routes/`)
- [query-client.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/lib/query-client.ts): `createAppQueryClient()` factory with coordinated `staleTime: 60_000`, `gcTime: 600_000`, and sensible retry defaults.
- [query-keys.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/lib/queries/query-keys.ts): Hierarchical query key factory (`queryKeys.health.status()`, `queryKeys.auth.session()`, `queryKeys.events.groups(filters)`, `queryKeys.rules.list()`, `queryKeys.admin.stats(scope)`).
- [health.queries.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/lib/queries/health.queries.ts): `healthQueries.status()` `queryOptions` factory using `fetchApiJson`.
- [router.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/router.tsx): `createAppRouter(queryClient)` with `context: { queryClient }`, `defaultPreload: 'intent'`, and `defaultPreloadStaleTime: 0` (`cache-single-source`).
- [__root.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/routes/__root.tsx): `createRootRouteWithContext<{ queryClient: QueryClient }>()` rendering `<AppShell><Outlet /></AppShell>` + `<Toaster />`.
- [index.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/routes/index.tsx): Home overview route using `<PageLayout>` and `<PageSection>` (zero `space-y-*` or `w-* h-*` violations).
- Update [App.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/App.tsx) and [main.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/main.tsx) to mount `QueryClientProvider` + `QueryErrorResetBoundary` + `RouterProvider`.

#### [NEW] Custom Reusable Layout & Feedback Components (1 component per file)
Every custom reusable component below gets its own file and is registered in `AGENTS.md`:
1. [AppShell.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/layout/AppShell.tsx) — Top-level application chrome (sticky semantic header with brand mark, primary navigation slot, right-hand status/user actions slot, `<Separator />`, and centered `<main>` viewport container).
2. [PageLayout.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/layout/PageLayout.tsx) — Standard page container enforcing consistent header anatomy (`title`, optional `description`, optional `badge`, optional `actions` slot), `<Separator />`, and vertical `flex flex-col gap-6` content flow.
3. [PageSection.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/layout/PageSection.tsx) — Reusable section block (`title`, optional `description`, optional `actions`, `children`) using semantic typography and `flex flex-col gap-4`.
4. [EmptyState.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/feedback/EmptyState.tsx) — Standard empty-list/empty-filter state accepting `icon?: LucideIcon` (component object per `shadcn/rules/icons.md`), `title`, `description`, and optional `action` node inside a dashed `Card`.
5. [ErrorState.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/feedback/ErrorState.tsx) — Standard error banner built on shadcn `Alert` (`variant="destructive"`) with `title`, `message`, and optional `onRetry` button (`<RotateCcw data-icon="inline-start" />`).
6. [PageLoadingSkeleton.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/feedback/PageLoadingSkeleton.tsx) — Standard route/section loading placeholder composing shadcn `Skeleton` + `Card` (`aria-busy="true"`).

#### [MODIFY] [vitest.config.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/vitest.config.ts)
#### [NEW] Test Setup & Custom Component/Helper Test Suite
- Configure `environment: 'jsdom'`, `@` path alias, `setupFiles: ['./src/test/setup.ts']`, and `include: ['src/**/*.test.{ts,tsx}', 'test/**/*.test.{ts,tsx}']`.
- [setup.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/test/setup.ts) & [render-with-providers.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/test/render-with-providers.tsx) — Shared Vitest + Testing Library setup with fresh per-test `QueryClient` (`retry: false`) and TanStack memory history router.
- Unit tests for **custom components & helpers only** (no tests for stock `components/ui/*`):
  - `src/components/layout/AppShell.test.tsx`
  - `src/components/layout/PageLayout.test.tsx`
  - `src/components/layout/PageSection.test.tsx`
  - `src/components/feedback/EmptyState.test.tsx`
  - `src/components/feedback/ErrorState.test.tsx`
  - `src/components/feedback/PageLoadingSkeleton.test.tsx`
  - `src/helpers/format-label.test.ts`
  - `src/helpers/api-client.test.ts`

---

### 6. Root Governance & Registry Document (`AGENTS.md`)

#### [NEW] [AGENTS.md](file:///Users/reddo/Work/sonrisa-pulse-alerts/AGENTS.md)
Create the authoritative workspace instructions file containing:
1. **Skill Activation Matrix (`.agents/skills/*`)**: Exact context triggers and mandatory rules for each of the 10 installed skills (`zod`, `node`, `drizzle-orm-patterns`, `postgresql-best-practices`, `mindrally-express-typescript`, `docker-development`, `react`, `shadcn`, `tanstack-query-best-practices`, `tanstack-integration-best-practices`).
2. **Component Architecture & Registry**:
   - `shadcn/ui`-first rule (`pnpm --filter @sonrisa/web dlx shadcn@latest search` / `docs` before creating any UI primitive).
   - Strict `1 reusable component = 1 file` rule + mandatory registration in `AGENTS.md` (with path, props, use cases, and composition examples).
   - Complete tables of installed `shadcn/ui` primitives (`src/components/ui/*`) and custom reusable components (`src/components/layout/*`, `src/components/feedback/*`).
3. **Testing Policy**:
   - Every custom reusable component gets a co-located `.test.tsx` using `renderWithProviders` and runs in `pnpm test`.
   - Stock `shadcn/ui` primitives in `src/components/ui/` do not get unit tests unless custom domain behavior is added.
   - Helpers and Zod schemas get unit tests covering happy, boundary, and error paths.
4. **Helper Functions Architecture & Registry**:
   - `1 helper = 1 file` inside package/app `helpers/` directories (`packages/shared/src/helpers/`, `packages/db/src/helpers/`, `apps/api/src/helpers/`, `apps/web/src/helpers/`).
   - Complete table of existing helpers, signatures, and when to use them.
5. **Standard Page Structure & Layout Contract**:
   - Mandatory route & JSX hierarchy (`AppShell` -> `PageLayout` -> `PageSection` + `EmptyState` / `ErrorState` / `PageLoadingSkeleton`), plus canonical TanStack Router `loader` (`ensureQueryData`) + `useSuspenseQuery` template and Tailwind/shadcn layout rules (`gap-*` over `space-y-*`, `size-*` over `w-* h-*`, semantic tokens only).
6. **Additional Consistency & Anti-Repetition Guardrails** (recommended additions):
   - **Contract-First Single Source of Truth (`@sonrisa/shared`)**: All domain constants, enums, request/response schemas, and inferred TS types (`z.infer`) live once in `@sonrisa/shared`; derive Create/Update schemas via `.shape`, `.pick()`, `.omit()`, `.partial()`.
   - **Query Key & `queryOptions` Factory Rule (`apps/web/src/lib/queries/`)**: Never write inline `queryKey` arrays or raw `fetch()` inside React components; define `queryOptions` once per endpoint and reuse across loaders, hooks, and `invalidateQueries`.
   - **Centralized HTTP & Error Envelopes (`fetchApiJson` & `ApiError`)**: Zero raw `fetch` boilerplate on the client and zero ad-hoc `{ error: ... }` JSON formatting in Express routes.
   - **Centralized Environment Lookups (`ENV_KEYS` + `RuntimeEnv`)**: Ban scattered `process.env.X` / magic strings; read through `RuntimeEnv`.
   - **Transactional DB + Audit Rule**: Multi-table writes and admin mutations + `recordAdminAuditLog` must share a `db.transaction(async (tx) => ...)`.
   - **Custom Hooks Registry (`apps/web/src/hooks/`)**: Shared stateful UI logic (2+ consumers) goes into `src/hooks/use-<name>.ts` (one hook per file) and gets listed in `AGENTS.md`.
   - **Strict Decoupled Channel Boundary**: Integration consumers (`apps/workers/src/integrations/*`) never import `@sonrisa/db`; they authenticate strictly over HTTP with `Bearer spa_svc_...` tokens.

---

## Verification Plan

### Automated Tests
1. **Dependency & Lockfile Sync:**
   ```bash
   pnpm install
   ```
2. **Full Workspace Build & Strict Typecheck (verifying `verbatimModuleSyntax`, `rewriteRelativeImportExtensions`, Zod 4 types, Drizzle relations, and TanStack Router types):**
   ```bash
   pnpm build
   pnpm typecheck
   ```
3. **Full Monorepo Test Suite (`@sonrisa/shared`, `@sonrisa/db`, `@sonrisa/api`, and `@sonrisa/web` custom component + helper tests):**
   ```bash
   pnpm test
   ```
4. **Native Node 24 Type-Stripping Smoke Check & Docker Compose Validation:**
   ```bash
   node --check apps/api/src/server.ts
   docker compose config -q
   ```

### Manual Verification
1. Start the API (`pnpm dev:api`) and Web Dashboard (`pnpm dev:web`) and open `http://localhost:5173` to confirm `AppShell`, `PageLayout`, and `PageSection` render cleanly with semantic shadcn styling in light/dark themes and zero console errors.
2. Review [AGENTS.md](file:///Users/reddo/Work/sonrisa-pulse-alerts/AGENTS.md) to confirm all skills, components, helpers, page layout patterns, and anti-repetition guardrails match your team workflow.
