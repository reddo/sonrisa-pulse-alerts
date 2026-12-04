# Sonrisa Pulse Alerts (v1 Minimal Test Build) — Step-by-Step Implementation Plan

## Goal Description

Build the greenfield **Sonrisa Pulse Alerts** v1 Minimal Test Build specified in [project_spec_business_plan_v1.md](file:///Users/reddo/Work/sonrisa-pulse-alerts/docs/project_spec_business_plan_v1.md), [auth-and-integrations.md](file:///Users/reddo/Work/sonrisa-pulse-alerts/docs/auth-and-integrations.md), and the supporting documents in [docs/](file:///Users/reddo/Work/sonrisa-pulse-alerts/docs).

All open design questions are now resolved. Execution is broken into **5 sequential, review-gated steps** so we never one-shot the codebase—after completing and verifying each step, work stops until you review and give the go-ahead for the next step.

> [!NOTE]
> **Documentation Sync Reminder:** Per [project_spec_business_plan_v1.md](file:///Users/reddo/Work/sonrisa-pulse-alerts/docs/project_spec_business_plan_v1.md#L3) and [auth-and-integrations.md](file:///Users/reddo/Work/sonrisa-pulse-alerts/docs/auth-and-integrations.md#L25), mirror any future `docs/` refinements in your **Sonrisa Pulse Alerts Project** Gemini Notebook sources.

---

## Locked-In Architecture & Workflow Rules

> [!IMPORTANT]
> **Gated Step-by-Step Execution Policy:**
>
> - **No One-Shotting:** Complete **only one step at a time**, run its verification checks, summarize what was built, and **wait for explicit user approval** before starting the next step.
> - **Confirmed Stack & Boundaries:**
>   1. **Monorepo (`pnpm` workspaces):** `packages/shared` (Zod + TS contract layer), `packages/db` (**Drizzle ORM** + PostgreSQL + `pg-boss` wrapper), `apps/api` (Express REST API), `apps/workers` (core pipeline workers + decoupled integration consumers), and `apps/web` (Vite + React + TypeScript + **Tailwind CSS + shadcn/ui**).
>   2. **User Auth & Pre-Provisioned Access:** Google OAuth (`google-auth-library`) backed by `users` + `workspace_members` (`member`, `workspace_admin`) and `ops_admin` bootstrap via `BOOTSTRAP_OPS_ADMIN_EMAILS`, plus opt-in `AUTH_DEV_BYPASS` (disabled by default; hard-blocked when `NODE_ENV=production`) documented in `.env.example`.
>   3. **Strict API-Driven Integration Independence:** Core pipeline + API + Dashboard operate with zero dependency on Email or Slack. Channel consumers (`email` via Resend, `slack` via `@slack/web-api`, plus local zero-key outbox fallback and any future integrations) receive **no `DATABASE_URL` or user OAuth tokens**—they authenticate with **scoped service tokens** (`Authorization: Bearer spa_svc_...`) against `POST /api/v1/integrations/dispatches/claim` and `POST /api/v1/integrations/dispatches/:id/report`.
>   4. **100% Keyless Default Free Sources:** Pre-seeded out of the box across `natural_disaster` (USGS, NOAA/NWS, NASA EONET, GDACS), `market_movement` (SEC EDGAR, CoinGecko/Coinbase, Frankfurter FX, Financial RSS), and `breaking_news` (Publisher/Wire RSS & Atom, GDELT DOC 2.0, optional NewsData.io, plus Synthetic Test Injector).

---

## System Architecture & Execution Order

```mermaid
flowchart TB
  subgraph Step1["Step 1: Scaffolding, Packages & Shared Contracts"]
    SH["packages/shared\nevents.ts · rules.ts · sources.ts · channels.ts · auth.ts · admin.ts"]
    ENV[".env.example files\nDocumented bootstrap, OAuth, AUTH_DEV_BYPASS & service keys"]
  end

  subgraph Step2["Step 2: Database & Core Backend API"]
    DB[("packages/db\nPostgreSQL 16 + Drizzle + pg-boss + Seed")]
    API["apps/api (Express)\nGoogle OAuth + workspace_members · Rules/Events/Admin\nClick Redirects · /api/v1/integrations/dispatches/*"]
  end

  subgraph Step3["Step 3: Web Dashboard"]
    WEB["apps/web\nReact + Tailwind + shadcn/ui\nSign-In · Alert Rules · Live Feed · Dual-Role Admin"]
  end

  subgraph Step4["Step 4: Core Ingestion & Rule Pipeline Workers"]
    ING["apps/workers (ingest)\nPolite HTTP Poller + Keyless Adapters"]
    EVAL["apps/workers (evaluation)\nDedup + Weighted Confirmation + Flat Rule Matcher"]
  end

  subgraph Step5["Step 5: Independent Consumer Integrations & Docker E2E"]
    EM["apps/workers (email consumer)\nHTTP Claim/Report via Bearer spa_svc_email_..."]
    SL["apps/workers (slack consumer)\nHTTP Claim/Report via Bearer spa_svc_slack_..."]
  end

  SH --> DB & API & WEB & ING & EVAL & EM & SL
  DB <--> API
  WEB <-->|"Session Cookie"| API
  ING --> DB
  EVAL <--> DB
  EM <-->|"Scoped Service Token (HTTP only)"| API
  SL <-->|"Scoped Service Token (HTTP only)"| API
```

---

## Gated Implementation Steps

### Step 1: Monorepo Scaffolding, Package Installation, Shared Contracts & `.env.example` Files

Set up the entire workspace skeleton, install dependencies across all packages/apps (including Tailwind CSS + **shadcn/ui** foundation in `apps/web`), write documented `.env.example` files, bring up local PostgreSQL via `docker-compose.yml`, and implement the complete `packages/shared` contract layer.

#### [NEW] Workspace & Tooling Root Files

- [package.json](file:///Users/reddo/Work/sonrisa-pulse-alerts/package.json), [pnpm-workspace.yaml](file:///Users/reddo/Work/sonrisa-pulse-alerts/pnpm-workspace.yaml), [tsconfig.base.json](file:///Users/reddo/Work/sonrisa-pulse-alerts/tsconfig.base.json), [.gitignore](file:///Users/reddo/Work/sonrisa-pulse-alerts/.gitignore), and [vitest.workspace.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/vitest.workspace.ts).
- [docker-compose.yml](file:///Users/reddo/Work/sonrisa-pulse-alerts/docker-compose.yml): Configures `postgres:16-alpine` (with healthcheck and persistent volume) ready immediately for local development, structured so API/worker/web container definitions plug in cleanly in Step 5.

#### [NEW] Documented Environment Templates

- [.env.example](file:///Users/reddo/Work/sonrisa-pulse-alerts/.env.example) (plus per-app pointers/overrides in `apps/api/.env.example`, `apps/workers/.env.example`, and `apps/web/.env.example`) with step-by-step setup comments:

  ```dotenv
  # ============================================================================
  # 1. Core Runtime & PostgreSQL (Used by apps/api & core pipeline workers ONLY)
  # ============================================================================
  NODE_ENV=development
  PORT=4000
  WEB_ORIGIN=http://localhost:5173
  API_BASE_URL=http://localhost:4000
  DATABASE_URL=postgres://sonrisa:sonrisa_dev@localhost:5432/sonrisa_pulse

  # ============================================================================
  # 2. First-Run Workspace & Ops Admin Bootstrap (Used by db:seed)
  # Pre-provisions the initial workspace and grants ops_admin + workspace_admin
  # to these Google account emails on first sign-in.
  # ============================================================================
  BOOTSTRAP_WORKSPACE_NAME="Sonrisa HQ"
  BOOTSTRAP_WORKSPACE_SLUG="sonrisa-hq"
  BOOTSTRAP_OPS_ADMIN_EMAILS="you@yourdomain.com"

  # ============================================================================
  # 3. Google OAuth & Local Dev Auth Bypass (apps/api)
  # Create an OAuth 2.0 Web Client in Google Cloud Console with redirect URI:
  #   http://localhost:4000/api/v1/auth/google/callback
  # Set AUTH_DEV_BYPASS=true ONLY in local dev/test to sign in as any seeded
  # workspace_members email without Google OAuth credentials (ignored in prod).
  # ============================================================================
  SESSION_SECRET="replace-with-at-least-32-random-bytes"
  GOOGLE_CLIENT_ID=""
  GOOGLE_CLIENT_SECRET=""
  GOOGLE_REDIRECT_URI="http://localhost:4000/api/v1/auth/google/callback"
  AUTH_DEV_BYPASS=false

  # ============================================================================
  # 4. Polite Ingestion & Optional Paid/Keyed Feed Credentials (apps/workers)
  # SEC EDGAR and NOAA/NWS require a descriptive User-Agent with contact email.
  # ============================================================================
  POLLING_USER_AGENT="SonrisaPulseAlerts/0.1 (ops@yourdomain.com)"
  NEWSDATA_API_KEY=""

  # ============================================================================
  # 5. Independent Channel Consumers (apps/workers integrations — NO DB ACCESS)
  # Scoped service tokens seeded in dev for /api/v1/integrations/dispatches/*.
  # Leave RESEND_API_KEY / SLACK_BOT_TOKEN blank to use zero-key local outbox!
  # ============================================================================
  EMAIL_INTEGRATION_API_KEY="spa_svc_email_dev_replace_me"
  SLACK_INTEGRATION_API_KEY="spa_svc_slack_dev_replace_me"
  RESEND_API_KEY=""
  EMAIL_FROM_ADDRESS="alerts@yourdomain.com"
  SLACK_BOT_TOKEN=""
  ```

#### [NEW] Package Skeletons & Installed Dependencies

- `packages/shared`: `zod`, TypeScript build + Vitest tests.
- `packages/db`: `drizzle-orm`, `drizzle-kit`, `pg`, `pg-boss` installed and wired to `@sonrisa/shared`.
- `apps/api`: `express`, `cors`, `cookie-parser`, `google-auth-library`, `tsx` installed with healthcheck stub (`GET /api/v1/health`).
- `apps/workers`: `fast-xml-parser`, `resend`, `@slack/web-api`, `tsx` installed with worker entrypoint stubs.
- `apps/web`: Vite + React + TypeScript + Tailwind CSS + **shadcn/ui** (`components.json`, `lib/utils.ts`, `lucide-react`, Radix primitives, `@tanstack/react-query`, `react-router-dom`) initialized and compiling cleanly.

#### [NEW] Shared Contract Layer (`packages/shared/src/`)

- `events.ts`: `EventCategorySchema`, `SeveritySchema`, `ConfirmationStateSchema`, `CanonicalEventSchema`, and locked-in confirmation threshold constants.
- `rules.ts`: Flat `AlertRuleSchema` (`category`, `keywordOrTopic`, `entity`, `region`, `threshold`, `latencyOverrideSeconds`, `destinationIds`, `ruleOperatorsExt`).
- `sources.ts`: `SourceSchema`, `WorkspaceSourceConfigSchema`, health states, and licensing fields (`licenseType`, `attributionRequired`, `attributionText`, `delayMinutes`, `redistributionAllowed`, `termsUrl`).
- `channels.ts`: `RichAlertPayloadSchema`, `ChannelDestinationSchema`, `DeliveryStatusSchema`, claim/report DTOs (`ClaimDispatchesRequestSchema`, `ReportDispatchOutcomeSchema`), and `NotificationChannel` interface.
- `auth.ts` & `admin.ts`: `WorkspaceRoleSchema`, session DTOs, `ServiceTokenScope`, `AuditLogEntry`, and `SourceGovernanceStats`.

**Step 1 Verification & 🛑 Gate 1:**

- Run `pnpm install`, `pnpm typecheck`, `pnpm build`, and `pnpm test` (validating shared Zod contracts).
- **Pause and wait for your review before starting Step 2.**

---

### Step 2: Database Layer (`packages/db`) & Core Backend API (`apps/api`)

Implement the PostgreSQL schema, migrations, seed script, authentication boundaries, user/admin CRUD endpoints, click-tracking redirects, core rule/confirmation evaluation services, and the scoped service-token Integration Dispatch API.

#### [NEW] Drizzle Schema, Queue Wrapper & Seeder (`packages/db/src/`)

- `schema.ts`:
  - Auth & access: `workspaces`, `users`, `workspace_members` (`UNIQUE(workspace_id, email)`), `app_sessions`, `service_api_keys` (SHA-256 hashed `spa_svc_...` keys with `scopes[]` and optional `workspace_id`).
  - Pipeline & governance: `sources` (including `weight` `1..10`, conditional polling headers, health status, and licensing columns), `workspace_source_configs`, `topics`, `dedup_groups`, `canonical_events`, `channel_destinations`, `alert_rules`, `alert_rule_destinations`, `alert_dispatches` (`queued` | `leased` | `sent` | `retryable_failure` | `permanent_failure`, `UNIQUE(rule_id, dedup_group_id, destination_id)`), `tracked_links`, `link_clicks`, and `admin_audit_logs`.
- `queue.ts`: Clean `CoreJobQueue` abstraction wrapping `pg-boss` for internal `event.evaluate` jobs.
- `seed.ts`: Idempotently seeds `BOOTSTRAP_WORKSPACE_NAME`, `BOOTSTRAP_OPS_ADMIN_EMAILS`, dev service keys, canonical topics, sample channel targets, and the 100% keyless default source catalog across all 3 categories.
- Core domain services (reused by both API test-injector and Step 4 workers): `dedup.service.ts`, `confirmation.service.ts`, and `rule-matcher.service.ts` (strict flat matching + `RichAlertPayload` snapshot & `clickToken` generation).

#### [NEW] Express Backend (`apps/api/src/`)

- **Google OAuth + `AUTH_DEV_BYPASS` + Membership Middleware (`src/auth/`):**
  - `GET /api/v1/auth/google` & `/callback`, `POST /api/v1/auth/dev-login` (strictly gated by `AUTH_DEV_BYPASS=true` and `NODE_ENV !== 'production'`), `GET /api/v1/auth/me`, `POST /api/v1/auth/switch-workspace`, `POST /api/v1/auth/logout`.
  - Denies unprovisioned emails with `403 ACCESS_NOT_PROVISIONED`.
  - `requireAuth`, `requireWorkspaceRole`, and `requireOpsAdmin` guards.
- **User & Dual-Role Admin Routes (`src/routes/`):**
  - `/api/v1/rules`: Workspace rule CRUD + matched dispatch history.
  - `/api/v1/events`: Paginated `dedup_groups` & `canonical_events` inspector.
  - `/api/v1/admin/sources`, `/topics`, `/channels`, `/members`, `/service-keys`, `/stats`, `/audit-logs`, plus `POST /api/v1/admin/test-events` (synthetic event injector so we can test confirmation & rules immediately in Step 2 & Step 3). Every admin mutation writes to `admin_audit_logs` transactionally.
  - `GET /api/v1/alerts/clicks/:clickToken`: Non-blocking `link_clicks` insert + `302` redirect.
- **Scoped Integration Dispatch API (`src/integrations/`):**
  - `requireServiceToken(scope)` middleware (`Bearer spa_svc_...`; rejects user session cookies).
  - `POST /api/v1/integrations/dispatches/claim` (`FOR UPDATE SKIP LOCKED` atomic lease) & `POST /api/v1/integrations/dispatches/:dispatchId/report` (handles `sent`, `retryable_failure` backoff, and `permanent_failure` destination flagging).

**Step 2 Verification & 🛑 Gate 2:**

- Run `docker compose up -d postgres`, `pnpm db:migrate`, `pnpm db:seed`, and Vitest suites covering confirmation math, flat rule matching, OAuth/RBAC/`AUTH_DEV_BYPASS` guards, `FOR UPDATE SKIP LOCKED` lease claiming, click redirects, and `admin_audit_logs`.
- **Pause and wait for your review before starting Step 3.**

---

### Step 3: Web Dashboard (`apps/web` — React + Tailwind CSS + shadcn/ui)

Build the complete operator and workspace web application using **shadcn/ui** components against the live Step 2 API.

#### [NEW] shadcn/ui Component Suite & App Shell (`apps/web/src/`)

- Install/configure shadcn components: `Button`, `Card`, `Tabs`, `Table`, `Badge`, `Dialog`, `Sheet`, `Input`, `Label`, `Select`, `Switch`, `Alert`, `DropdownMenu`, `Separator`, `Tooltip`, `Skeleton`, and `Sonner` toasts.
- **Auth Screens:**
  - `LoginPage.tsx`: "Continue with Google" button + clearly labeled Dev Quick-Sign-In selector when `AUTH_DEV_BYPASS` is enabled on the backend.
  - `AccessDeniedPage.tsx`: Shown on `403 ACCESS_NOT_PROVISIONED` with instructions to contact a Workspace/Ops Admin.
- **Main Navigation & Header:** Workspace switcher dropdown, active role pill (`Ops Admin` / `Workspace Admin` / `Member`), and views:
  1. **Alert Rules (`RulesPage.tsx`):** Create/edit/toggle flat rules (`category`, `keyword/topic`, `entity`, `region`, numeric/% `threshold`, `latencyOverrideSeconds`, destination targets) + live table of queued/sent/failed dispatches with clickable tracked source links.
  2. **Live Event Feed & Simulator (`EventsPage.tsx`):** Inspect `dedup_groups` (`unconfirmed` vs `confirmed`, distinct source count, combined weight) and trigger synthetic multi-source events from a slide-over drawer to test confirmation & rules visually.
  3. **Dual-Role Tabbed Admin Console (`AdminPage.tsx`):**
     - **Sources & Licensing:** Global source editor, inline `weight` (`1–10`) & `default_severity` controls, health status pills, and licensing compliance badges (`⚠️ Delayed Xm`, `🚫 No Redistribution`, `Attribution Required`) for `ops_admin`; workspace source toggles (`workspace_source_configs`) for `workspace_admin`.
     - **Topics:** Canonical global topics (`ops_admin`) and workspace topics (`workspace_admin`).
     - **Channels & Service Keys:** Email & Slack (`workspaceId` + `channelId`) opt-in targets, local dev outbox viewer, and **Scoped Service API Keys** mint/revoke UI (`spa_svc_...`).
     - **Workspace Members:** Pre-provision Google emails with `member` or `workspace_admin` roles.
     - **Stats & Audit Logs:** Funnel cards (Raw → Deduped → Confirmed → Dispatched → Clicked), per-source CTR & governance table, and `admin_audit_logs` diff viewer (`ops_admin`).

**Step 3 Verification & 🛑 Gate 3:**

- Run `pnpm build` & `pnpm typecheck` across `apps/web`, start `apps/api` + `apps/web`, and verify login, rule creation, synthetic event confirmation (`queued` dispatches visible with zero channel consumers running), click-tracking CTR updates, and dual-role Admin tabs.
- **Pause and wait for your review before starting Step 4.**

---

### Step 4: Core Ingestion & Evaluation Workers (`apps/workers` Core Pipeline)

Build the background `ingest` and `evaluation` workers so live public feeds flow into the platform automatically.

#### [NEW] Polite HTTP Poller & Free Source Adapters (`apps/workers/src/ingest/`)

- `http-poller.ts`: Enforces `AbortSignal.timeout`, compliant `User-Agent` (`POLLING_USER_AGENT`), `If-None-Match` / `If-Modified-Since` (`304` short-circuit), exponential backoff with full jitter + `Retry-After` on `429`/`5xx`, and `degraded` / `quarantined` health transitions.
- Free keyless source adapters:
  - `natural_disaster`: `usgs-earthquake.ts`, `noaa-nws.ts`, `nasa-eonet.ts`, `gdacs.ts`
  - `market_movement`: `sec-edgar.ts`, `crypto-fx.ts` (CoinGecko/Coinbase & Frankfurter), `financial-rss.ts`
  - `breaking_news`: `rss-atom.ts`, `gdelt.ts`, plus optional `newsdata.ts` (active only when `NEWSDATA_API_KEY` is provided).
- `evaluation/main.ts`: `pg-boss` worker consuming `event.evaluate` jobs, deduplicating, computing weighted confirmation, matching workspace rules, and writing `queued` `alert_dispatches`.

**Step 4 Verification & 🛑 Gate 4:**

- Run unit tests for every source adapter (using captured real feed fixtures) and polite poller backoff/ETag behavior, then run `worker:ingest` + `worker:evaluation` locally to verify live events populate the Dashboard automatically.
- **Pause and wait for your review before starting Step 5.**

---

### Step 5: Independent Consumer Integrations (`email` & `slack`) & Docker Packaging

Build the standalone Email and Slack integration consumers that talk strictly to `/api/v1/integrations/dispatches/*` using scoped service tokens, and finalize full-stack Docker Compose packaging.

#### [NEW] Decoupled Integration Consumers (`apps/workers/src/integrations/`)

- `consumer-runner.ts`: Generic HTTP lease/report loop configured solely with `API_BASE_URL`, `SERVICE_API_KEY`, and any `NotificationChannel` implementation (**zero `@sonrisa/db` imports**).
- `email/email.channel.ts`: Implements `NotificationChannel` (`channelType = 'email'`) using `resend` (HTML + plain-text + required `attributionText` + tracked source URLs), falling back to structured local outbox delivery when `RESEND_API_KEY` is blank.
- `slack/slack.channel.ts`: Implements `NotificationChannel` (`channelType = 'slack'`) using `@slack/web-api` Block Kit messages to `(slackWorkspaceId, slackChannelId)` opt-ins (or local Block Kit outbox fallback when `SLACK_BOT_TOKEN` is blank), classifying `429`/`5xx` as `retryable_failure` and `channel_not_found` / `not_in_channel` / `invalid_auth` as `permanent_failure`.

#### [NEW] Full Containerization ([Dockerfile](file:///Users/reddo/Work/sonrisa-pulse-alerts/Dockerfile) & [docker-compose.yml](file:///Users/reddo/Work/sonrisa-pulse-alerts/docker-compose.yml))

- Multi-stage Docker build running `postgres`, `db-migrate-seed`, `api`, `worker-ingest`, `worker-evaluation`, `worker-email`, `worker-slack`, and `web`.
- Enforces strict secret isolation in `docker-compose.yml`: `worker-email` and `worker-slack` are never passed `DATABASE_URL`, `SESSION_SECRET`, or `GOOGLE_CLIENT_SECRET`.

**Step 5 Verification & Final Walkthrough:**

- Run full test suite (`pnpm typecheck && pnpm lint && pnpm test`) and bring up the full containerized stack (`docker compose up --build -d`) to verify end-to-end live ingestion → confirmation → rule matching → scoped-token HTTP claim/delivery → click redirect CTR tracking, then produce `walkthrough.md`.
