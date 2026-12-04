# Sonrisa Pulse Alerts (v1 Minimal Test Build) — Implementation Plan

## Goal Description
Build the greenfield **Sonrisa Pulse Alerts** v1 Minimal Test Build specified in [project_spec_business_plan_v1.md](file:///Users/reddo/Work/sonrisa-pulse-alerts/docs/project_spec_business_plan_v1.md), [auth-and-integrations.md](file:///Users/reddo/Work/sonrisa-pulse-alerts/docs/auth-and-integrations.md), and the supporting architecture documents in [docs/](file:///Users/reddo/Work/sonrisa-pulse-alerts/docs).

The platform monitors **breaking news**, **market movements**, and **natural disasters** using free public feeds, normalizing heterogeneous payloads into a single **Canonical Event** pipeline with rolling-window deduplication, multi-source weighted confirmation, flat user alert rule matching, lightweight click-through rate (CTR) tracking, **Google OAuth + pre-provisioned `workspace_members` access control**, and **API-driven integration independence**—where core ingestion and rule evaluation function completely independently of downstream channels, and **Email**, **Slack**, and any future integrations consume dispatches over REST API contracts using scoped service tokens.

> [!NOTE]
> **Documentation Sync Reminder:** Per [project_spec_business_plan_v1.md](file:///Users/reddo/Work/sonrisa-pulse-alerts/docs/project_spec_business_plan_v1.md#L3) and [auth-and-integrations.md](file:///Users/reddo/Work/sonrisa-pulse-alerts/docs/auth-and-integrations.md#L25), mirror any future `docs/` refinements in your **Sonrisa Pulse Alerts Project** Gemini Notebook sources.

---

## Locked-In Decisions (Confirmed)

> [!IMPORTANT]
> **Architecture & Stack Decisions Confirmed from Spec & Review:**
> 1. **Contract-First Monorepo (`pnpm` workspaces):**
>    - `packages/shared`: Single source of truth (`events.ts`, `rules.ts`, `sources.ts`, `channels.ts`, `auth.ts`, `admin.ts`) shared across `apps/api`, `apps/workers`, and `apps/web`.
>    - `packages/db`: **Drizzle ORM** (`drizzle-orm` + `pg`) schema, migrations, seeders, and `pg-boss` queue abstraction used by `apps/api` and core pipeline workers (`ingest`, `evaluation`).
>    - `apps/api`: Express + TypeScript REST API enforcing Google OAuth user sessions on app/admin routes and scoped service tokens on `/api/v1/integrations/...` routes.
>    - `apps/workers`: Separate entrypoints for core pipeline workers (`ingest`, `evaluation`) and **independent API-driven channel consumers** (`email`, `slack`).
>    - `apps/web`: Vite + React + TypeScript + **Tailwind CSS + shadcn/ui** component system.
> 2. **Strict API-Driven Integration Independence:**
>    - Core ingestion, deduplication, confirmation, and rule evaluation run 100% independently of Slack, Email, or any future channel—even with zero channel consumers running, events are confirmed, matched, and persisted as queued dispatches.
>    - Channel consumers (`email`, `slack`, and future webhooks/Teams/SMS) **do not access PostgreSQL or user OAuth tokens**. They authenticate exclusively with **scoped service tokens / API keys** (`Authorization: Bearer spa_svc_...`) and consume/acknowledge dispatches via `/api/v1/integrations/dispatches/*`.
> 3. **Google OAuth + Pre-Provisioned Membership:**
>    - Google OAuth verifies identity/email on `apps/api`; authorization comes strictly from pre-provisioned `workspace_members` (`member`, `workspace_admin`) and platform `ops_admin` assignment—no self-signup or email invite tokens in v1.
> 4. **Keyless Free Default Feeds + Local Delivery Fallback:**
>    - Pre-seeded keyless feeds across all 3 domains (USGS, NOAA/NWS, NASA EONET, GDACS, SEC EDGAR, CoinGecko/Coinbase, Frankfurter FX, RSS/Atom, GDELT, plus Synthetic Test Feed) and **Resend** + **`@slack/web-api`** consumers with automatic local outbox capture when provider keys are unset.

---

## Remaining Confirmations (Minor Details)

Everything structural is locked in. Please confirm if these three minor implementation defaults look good before we begin Phase 1:

1. **First-Run `ops_admin` & Workspace Bootstrap via `.env`:**
   - Since access requires pre-provisioned `workspace_members` (and DB/allowlist assignment for `ops_admin`), we plan to read `BOOTSTRAP_OPS_ADMIN_EMAILS` (comma-separated Google emails) and `BOOTSTRAP_WORKSPACE_NAME` from `.env` during `db:seed` so your Google account immediately has `ops_admin` + `workspace_admin` access on first login, from which you can pre-provision additional emails in the Admin UI.
2. **Opt-In Local Test Auth Mode (`AUTH_DEV_BYPASS`):**
   - Google OAuth (`google-auth-library` authorization code flow) will be the standard login mechanism. Should we also include a strictly opt-in `AUTH_DEV_BYPASS=true` flag (disabled by default; ignored if `NODE_ENV=production`) so automated E2E tests or offline container runs without Google Cloud OAuth credentials can establish a session as a seeded `workspace_members` user?
3. **Integration Consumer Protocol (Atomic Lease Claim + Outcome Report):**
   - Channel consumers will poll `POST /api/v1/integrations/dispatches/claim` (atomic PostgreSQL `FOR UPDATE SKIP LOCKED` lease) and report results to `POST /api/v1/integrations/dispatches/:id/report` using their scoped service token (`integrations:consume:<channel>`). Confirming this pull/lease API contract matches how you want Slack, Email, and future external integrations to consume dispatches.

---

## System Architecture & Auth / Integration Boundaries

```mermaid
flowchart TB
  subgraph ExternalFeeds["Free Public Data Feeds"]
    ND["Natural Disasters\nUSGS · NOAA · EONET · GDACS"]
    MM["Market Movements\nSEC EDGAR · Crypto/FX · RSS"]
    BN["Breaking News\nPublisher RSS/Atom · GDELT"]
  end

  subgraph CoreWorkers["Core Pipeline Workers (apps/workers)"]
    ING["ingest worker\nPolite HTTP Poller + Normalizers"]
    EVAL["evaluation worker\nDedup + Weighted Confirmation + Flat Rules"]
  end

  subgraph CoreStorage["Core Persistence (packages/db)"]
    PG[("PostgreSQL 16 (Drizzle)\nusers, workspace_members, service_api_keys,\nsources, dedup_groups, canonical_events,\nalert_rules, alert_dispatches, link_clicks, admin_audit_logs")]
    Q[["pg-boss Core Queue\nevent.evaluate"]]
  end

  subgraph CoreAPI["Express Backend (apps/api)"]
    AUTH["Google OAuth + Session Guard\n(workspace_members + ops_admin)"]
    REST["User & Admin API\n/api/v1/rules, /events, /admin/*"]
    INT_API["Integration Dispatch API\n/api/v1/integrations/dispatches/claim & /report\n(Scoped Service Token Guard)"]
    CLK["Public Click Redirect\nGET /api/v1/alerts/clicks/:clickToken (302)"]
  end

  subgraph IndependentConsumers["Independent Channel Consumers (apps/workers or External)"]
    EM_W["Email Consumer\nNotificationChannel (Resend / Local Outbox)"]
    SL_W["Slack Consumer\nNotificationChannel (@slack/web-api / Local Outbox)"]
    FUT["Future Consumers\n(Webhooks, Teams, SMS, Push)"]
  end

  subgraph Frontend["Frontend SPA (apps/web)"]
    WEB["React + Tailwind + shadcn/ui\nGoogle Sign-In · Rules · Dual-Role Admin"]
  end

  ExternalFeeds -->|"ETag / If-Modified-Since\nBackoff + User-Agent"| ING
  ING -->|"CanonicalEvent"| PG
  ING -->|"enqueue"| Q
  Q --> EVAL
  EVAL <-->|"confirm & create\nalert_dispatches (queued)"| PG

  WEB <-->|"Google OAuth Session Cookie"| AUTH
  AUTH --> REST
  REST <--> PG
  INT_API <-->|"FOR UPDATE SKIP LOCKED"| PG
  CLK -->|"non-blocking link_clicks"| PG

  EM_W <-->|"Bearer spa_svc_email_...\n(HTTP only — NO DB access)"| INT_API
  SL_W <-->|"Bearer spa_svc_slack_...\n(HTTP only — NO DB access)"| INT_API
  FUT -.->|"Bearer spa_svc_<channel>_..."| INT_API
```

---

## Proposed Changes & Phased Build Strategy

### Phase 1: Monorepo Workspace & Shared Contracts (`packages/shared`)
Scaffold the `pnpm` monorepo (`packages/shared`, `packages/db`, `apps/api`, `apps/workers`, `apps/web`) and author all Zod schemas and TypeScript interfaces first.

#### [NEW] [package.json](file:///Users/reddo/Work/sonrisa-pulse-alerts/package.json), [pnpm-workspace.yaml](file:///Users/reddo/Work/sonrisa-pulse-alerts/pnpm-workspace.yaml) & [tsconfig.base.json](file:///Users/reddo/Work/sonrisa-pulse-alerts/tsconfig.base.json)
- Configures `pnpm` workspaces, strict TypeScript (`"strict": true`, `"noUncheckedIndexedAccess": true`), ESLint, and Vitest workspace test runner.

#### [NEW] Contract Modules in `packages/shared/src/`
- [events.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/shared/src/events.ts): `EventCategorySchema` (`breaking_news` | `market_movement` | `natural_disaster`), `SeveritySchema` (`critical` | `high` | `standard`), `ConfirmationStateSchema` (`unconfirmed` | `confirmed`), `CanonicalEventSchema`, and confirmation threshold constants.
- [rules.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/shared/src/rules.ts): Flat `AlertRuleSchema` (`category`, `keywordOrTopic`, `entity`, `region`, optional `threshold: { metric, operator, value }`, `cadence`, `latencyOverrideSeconds`, `destinationIds`, plus `ruleOperatorsExt` reserved for v2).
- [sources.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/shared/src/sources.ts): `SourceSchema`, `WorkspaceSourceConfigSchema`, health states (`healthy` | `degraded` | `quarantined`), and licensing metadata (`licenseType`, `attributionRequired`, `attributionText`, `delayMinutes`, `redistributionAllowed`, `termsUrl`).
- [channels.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/shared/src/channels.ts): Extensible `ChannelTypeSchema` (`'email' | 'slack' | (string & {})`), `RichAlertPayloadSchema`, `ChannelDestinationSchema`, `DeliveryStatusSchema` (`queued` | `leased` | `sent` | `retryable_failure` | `permanent_failure`), integration claim/report DTOs (`ClaimDispatchesRequestSchema`, `ClaimDispatchesResponseSchema`, `ReportDispatchOutcomeSchema`), and the `NotificationChannel` interface:
  ```ts
  export interface NotificationChannel {
    readonly channelType: string;
    send(payload: RichAlertPayload, destination: ChannelDestination): Promise<DeliveryResult>;
  }
  ```
- [auth.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/shared/src/auth.ts) & [admin.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/shared/src/admin.ts): `WorkspaceRoleSchema` (`workspace_admin` | `member`), `AuthenticatedSession`, `ServiceTokenScope` (`integrations:consume:*`, `integrations:consume:email`, `integrations:consume:slack`), `AuditLogEntry`, and `SourceGovernanceStats`.

---

### Phase 2: Database Layer & Queue Abstraction (`packages/db`)
Implement the Drizzle ORM schema, migrations, bootstrap seeding, and `pg-boss` queue wrapper.

#### [NEW] [packages/db/src/schema.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/db/src/schema.ts)
1. **Identity, Pre-Provisioned Membership & Service Auth Tables:**
   - `workspaces`: `id`, `name`, `slug`, `created_at`.
   - `users`: `id`, `email` (unique, lowercase), `google_sub` (unique, nullable until first OAuth sign-in), `name`, `avatar_url`, `is_ops_admin` (`boolean`, default `false` — DB/allowlist controlled), `last_login_at`, `created_at`.
   - `workspace_members`: `id`, `workspace_id`, `email` (normalized lowercase Google email pre-provisioned by admin), `user_id` (nullable FK populated on Google sign-in), `role` (`workspace_admin` | `member`), `created_by_user_id`, `created_at` — `UNIQUE (workspace_id, email)`.
   - `app_sessions`: `id` (hashed session token), `user_id`, `active_workspace_id`, `expires_at`, `created_at`.
   - `service_api_keys`: Scoped credentials for independent channel/integration consumers (`id`, `name`, `key_prefix`, `key_hash` SHA-256, `scopes` `text[]` e.g. `['integrations:consume:slack']`, `workspace_id` nullable for global channel workers vs workspace-scoped custom consumers, `last_used_at`, `revoked_at`, `created_by_user_id`, `created_at`).
2. **Sources, Topics & Canonical Event Pipeline Tables:**
   - `sources`: Global source config, `weight` (`1..10`), `default_severity`, conditional polling cache (`etag`, `last_modified`), backoff/health tracking, non-secret `adapter_config` (`jsonb`), and licensing columns (`license_type`, `attribution_required`, `attribution_text`, `delay_minutes`, `redistribution_allowed`, `terms_url`).
   - `workspace_source_configs`: `(workspace_id, source_id)` enablement and `config_overrides` (`jsonb`).
   - `topics`: Global canonical topics (`workspace_id IS NULL`) and workspace topics (`workspace_id IS NOT NULL`).
   - `dedup_groups`: Rolling-window clusters (`fingerprint`, `category`, `severity`, `confirmation_state`, `distinct_source_count`, `combined_weight`, `source_weights` `jsonb`, `latest_metrics` `jsonb`, `first_seen_at`, `window_expires_at`, `confirmed_at`).
   - `canonical_events`: Normalized events linked to `dedup_group_id` and `source_id`, with `metrics` (`jsonb`) and `raw_payload` (`jsonb`).
3. **Rules, API-Driven Dispatches, Clicks & Audit Logs:**
   - `channel_destinations`: Workspace targets (`channel_type`, `label`, `destination_config` `jsonb` e.g. `{ emailAddress }` or `{ slackWorkspaceId, slackChannelId }`, `enabled`, `failure_reason`).
   - `alert_rules` & `alert_rule_destinations`: Flat filter fields, threshold operator/value, `latency_override_seconds`, `cadence`, and `rule_operators_ext` (`jsonb`).
   - `alert_dispatches`: Core dispatch ledger decoupling rule evaluation from channel consumers:
     - `id`, `workspace_id`, `rule_id`, `dedup_group_id`, `event_id`, `destination_id`, `channel_type`, `severity`
     - `status` (`queued` | `leased` | `sent` | `retryable_failure` | `permanent_failure`)
     - `scheduled_for` (computed from severity latency default or per-rule override, and updated on retry backoff), `lease_expires_at`, `leased_by_key_id`
     - `attempt_count`, `provider_message_id`, `error_code`, `error_message`, `sent_at`
     - `payload_snapshot` (`jsonb` storing the complete `RichAlertPayload` with tracked click URLs and attribution)
     - `UNIQUE (rule_id, dedup_group_id, destination_id)` for strict deduplication idempotency.
   - `tracked_links` & `link_clicks`: Maps `:clickToken` → `source_url` and logs non-blocking click telemetry (`alert_id`, `event_id`, `source_id`, `rule_id`, `workspace_id`, `channel`, `clicked_at`).
   - `admin_audit_logs`: Records all admin mutations (`sources`, `topics`, `workspace_members`, `service_api_keys`, `workspace_source_configs`).

#### [NEW] [packages/db/src/queue.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/db/src/queue.ts) & [seed.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/db/src/seed.ts)
- Wraps `pg-boss` behind `CoreJobQueue` (`publish`, `subscribe`) for internal `event.evaluate` coordination.
- Seeds bootstrap workspace, `BOOTSTRAP_OPS_ADMIN_EMAILS` in `users` + `workspace_members`, initial service tokens (when `EMAIL_INTEGRATION_API_KEY` / `SLACK_INTEGRATION_API_KEY` are provided in `.env`, hashes and registers them idempotently so local `docker compose up` connects out of the box), and the 100% keyless free source set across all 3 domains.

---

### Phase 3: Core Pipeline Workers (`apps/workers/src/ingest` & `evaluation`)
Build the core ingestion and rule-evaluation workers that operate with zero knowledge of Email or Slack SDKs.

#### [NEW] Polite HTTP Poller & Free Source Adapters (`apps/workers/src/ingest/`)
- `http-poller.ts`: `fetch` + `AbortSignal.timeout`, compliant `User-Agent` (`POLLING_USER_AGENT`), `If-None-Match` / `If-Modified-Since` (`304` handling), `429`/`5xx` exponential backoff with jitter + `Retry-After`, and automatic `degraded` / `quarantined` health flagging.
- Domain normalizers in `adapters/`:
  - **Natural Disasters:** `usgs-earthquake.ts`, `noaa-nws.ts`, `nasa-eonet.ts`, `gdacs.ts`
  - **Market Movements:** `sec-edgar.ts`, `crypto-fx.ts` (CoinGecko/Coinbase & Frankfurter), `financial-rss.ts`
  - **Breaking News:** `rss-atom.ts`, `gdelt.ts`, optional `newsdata.ts` (if env key set), plus `synthetic.ts` for deterministic multi-source confirmation tests.

#### [NEW] Deduplication, Confirmation & Flat Rule Engine (`apps/workers/src/evaluation/`)
- `dedup.service.ts`: Category-specific rolling-window fingerprinting and `source_weights` map updates (ensuring magnitude/story revisions from the same source enrich `latest_metrics` without inflating distinct-source weight).
- `confirmation.service.ts`: Enforces locked-in v1 thresholds:
  - `critical`: 1 source `weight >= 8` **OR** `combinedWeight >= 10`
  - `high`: `combinedWeight >= 10`
  - `standard`: `distinctSourceCount >= 2` **AND** `combinedWeight >= 8`
- `rule-matcher.service.ts` & `dispatch-writer.service.ts`:
  - Matches active flat rules (`category`, `keywordOrTopic`, `entity`, `region`, `threshold`; missing `region` or `metrics[metric]` fails the rule) respecting `workspace_source_configs`.
  - Mints `tracked_links` (`clickToken`s), constructs the canonical `RichAlertPayload` (enforcing `attributionText` when `attribution_required = true` and noting `delay_minutes > 0`), and inserts `alert_dispatches` (`status = 'queued'`, `scheduled_for = now + latencySeconds`). **Core processing ends cleanly here.**

---

### Phase 4: Express API, Google OAuth & Integration Dispatch Endpoints (`apps/api`)
Expose two cleanly separated authentication planes on `apps/api`: Google OAuth sessions for human users/admins, and scoped service tokens for channel integrations.

#### [NEW] Google OAuth & Membership Guards (`apps/api/src/auth/`)
- `google-oauth.routes.ts`:
  - `GET /api/v1/auth/google` & `GET /api/v1/auth/google/callback`: Verifies Google OAuth2 authorization code / ID token using `google-auth-library`.
  - Queries `workspace_members` by verified lowercase email (and checks `users.is_ops_admin` / bootstrap allowlist).
  - **If not pre-provisioned:** Rejects login (`403`) and redirects/responds with `ACCESS_NOT_PROVISIONED` so the UI displays a clear message asking an admin to add their email to a workspace.
  - **If pre-provisioned:** Upserts `users`, binds `workspace_members.user_id`, creates an `app_sessions` row (`httpOnly`, `SameSite=Lax` cookie), and sets `active_workspace_id`.
  - `GET /api/v1/auth/me`, `POST /api/v1/auth/switch-workspace`, `POST /api/v1/auth/logout`.
- `session.middleware.ts`: `requireAuth`, `requireWorkspaceRole('workspace_admin' | 'member')`, and `requireOpsAdmin` enforcing workspace isolation and resource ownership on `/api/v1/rules`, `/api/v1/events`, and `/api/v1/admin/*`.

#### [NEW] Scoped Service Token Guard & Integration API (`apps/api/src/integrations/`)
- `service-token.middleware.ts`: Validates `Authorization: Bearer spa_svc_...` against SHA-256 hashes in `service_api_keys` (checking `revoked_at IS NULL` and required scope such as `integrations:consume:email` or `integrations:consume:slack`). Rejects user OAuth cookies on integration endpoints and rejects service tokens on user/admin endpoints.
- `integrations.routes.ts`:
  - `POST /api/v1/integrations/dispatches/claim`: Atomically leases due dispatches (`status IN ('queued', 'retryable_failure') AND scheduled_for <= NOW()`, `ORDER BY severity_priority DESC, scheduled_for ASC`, `FOR UPDATE SKIP LOCKED`), transitioning them to `leased` with `lease_expires_at` and returning `RichAlertPayload` + `ChannelDestination`.
  - `POST /api/v1/integrations/dispatches/:dispatchId/report`: Accepts `{ status: 'sent' | 'retryable_failure' | 'permanent_failure', providerMessageId?, errorCode?, errorMessage?, retryAfterSeconds? }`. Computes exponential retry `scheduled_for` (capped at max attempts) for `retryable_failure`, or flags broken destinations on `permanent_failure`.
  - `GET /api/v1/integrations/outbox` (dev/ops inspection of local fallback deliveries when external provider keys are unset).

#### [NEW] User, Admin & Click-Tracking Routes (`apps/api/src/routes/`)
- `GET /api/v1/alerts/clicks/:clickToken`: Public endpoint recording non-PII `link_clicks` asynchronously and returning `302 Found` to `source_url`.
- `/api/v1/rules` & `/api/v1/events`: Workspace-scoped rule CRUD (with ownership checks for `member` vs `workspace_admin`) and live canonical event / dedup group explorer.
- `/api/v1/admin/sources`, `/api/v1/admin/topics`, `/api/v1/admin/channels`, `/api/v1/admin/members`, `/api/v1/admin/service-keys`, `/api/v1/admin/stats`, `/api/v1/admin/audit-logs`: Dual-role admin endpoints writing `admin_audit_logs` on every mutation.

---

### Phase 5: Independent Channel Consumers (`apps/workers/src/integrations`)
Implement Email and Slack as standalone API consumers using a shared reusable polling runner (`IntegrationConsumerRunner`) that any future integration can also reuse.

#### [NEW] [consumer-runner.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/workers/src/integrations/consumer-runner.ts)
- Generic HTTP client configured only with `API_BASE_URL`, `SERVICE_API_KEY`, and any `NotificationChannel` implementation from `@sonrisa/shared` (**zero `@sonrisa/db` imports**).
- Claims batches from `POST /api/v1/integrations/dispatches/claim`, invokes `channel.send(payload, destination)`, and posts `DeliveryResult` to `POST /api/v1/integrations/dispatches/:id/report`.

#### [NEW] [email.channel.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/workers/src/integrations/email/email.channel.ts) & [slack.channel.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/workers/src/integrations/slack/slack.channel.ts)
- **`EmailChannel` (`channelType = 'email'`):** Renders responsive HTML + plain-text alert payloads (with mandatory source attribution and tracked click links) via `resend` SDK, or logs structured HTML/text previews in local dev mode when `RESEND_API_KEY` is unset.
- **`SlackChannel` (`channelType = 'slack'`):** Posts Block Kit messages via `@slack/web-api` (`chat.postMessage`) to `(slackWorkspaceId, slackChannelId)` opt-in destinations (or structured Block Kit local capture when `SLACK_BOT_TOKEN` is unset). Maps HTTP `429` (`Retry-After`) and `5xx` to `retryable_failure`, and `channel_not_found` / `not_in_channel` / `invalid_auth` / `token_revoked` to `permanent_failure`.

---

### Phase 6: React + Tailwind + shadcn/ui Frontend (`apps/web`) & Docker Packaging
Build the operator and workspace UI with **shadcn/ui** components and package all services in Docker Compose.

#### [NEW] `apps/web/src/` (Vite + React + TypeScript + Tailwind CSS + shadcn/ui)
- **shadcn/ui Setup (`components.json` & `src/components/ui/*`):** `Button`, `Card`, `Tabs`, `Table`, `Badge`, `Dialog`, `Sheet`, `Form`, `Input`, `Select`, `Switch`, `Alert`, `DropdownMenu`, `Tooltip`, `Skeleton`, and `Sonner` notifications.
- **Auth & Workspace Shell:**
  - **Sign-In Screen (`pages/LoginPage.tsx`):** "Continue with Google" OAuth flow.
  - **Access Not Provisioned Screen (`pages/AccessDeniedPage.tsx`):** Clean alert card displaying the signed-in Google email and instructing an admin to add it to `workspace_members`.
  - **App Header:** Active workspace switcher (`DropdownMenu`), role badge (`Ops Admin`, `Workspace Admin`, `Member`), and navigation (`Alert Rules`, `Live Feed`, `Admin Console`).
- **User Alert Rules (`pages/RulesPage.tsx`):**
  - shadcn `Sheet` / `Dialog` rule editor supporting flat filters (`category`, `keyword/topic`, `entity`, `region`), numeric/% thresholds (`metric`, `operator`, `value`), optional latency override, and workspace channel destination multi-select.
  - Recent matched dispatches table showing delivery status (`queued`, `sent`, `retryable_failure`, `permanent_failure`) even when channel workers are paused—demonstrating core platform independence.
- **Dual-Role Tabbed Admin Console (`pages/AdminPage.tsx`):**
  1. **Sources & Licensing:** Global CRUD, `weight` (`1–10`) & `default_severity` controls, health status badges, licensing compliance badges (`Delayed Xm`, `No Redistribution`, `Attribution Required`) for `ops_admin`; workspace source enablement toggles (`workspace_source_configs`) for `workspace_admin`.
  2. **Topics:** Canonical global topics (`ops_admin`) and workspace topics (`workspace_admin`).
  3. **Channels & Integrations:** Configure workspace Slack (`workspaceId` + `channelId`) & Email destinations (`workspace_admin`), plus **Scoped Integration API Keys** management (`ops_admin` / `workspace_admin`) to mint/revoke service tokens for Email, Slack, or new custom consumers.
  4. **Workspace Members:** Pre-provision user Google emails with `member` or `workspace_admin` roles (`workspace_admin` & `ops_admin`).
  5. **Stats & Audit Dashboard:** Event funnel metrics (Raw → Deduped → Confirmed → Dispatched → Clicked), per-source CTR & governance table, and `admin_audit_logs` diff inspector (`ops_admin`).

#### [NEW] [Dockerfile](file:///Users/reddo/Work/sonrisa-pulse-alerts/Dockerfile), [docker-compose.yml](file:///Users/reddo/Work/sonrisa-pulse-alerts/docker-compose.yml) & [.env.example](file:///Users/reddo/Work/sonrisa-pulse-alerts/.env.example)
- Multi-stage Docker build supporting `postgres`, `db-migrate`, `api`, `worker-ingest`, `worker-evaluation`, `worker-email`, `worker-slack`, and `web`.
- Note how `worker-email` and `worker-slack` in `docker-compose.yml` receive **only** `API_BASE_URL` + their scoped `SERVICE_API_KEY` + provider credentials (`RESEND_API_KEY` / `SLACK_BOT_TOKEN`)—and **not** `DATABASE_URL` or `GOOGLE_CLIENT_SECRET`, proving architectural isolation at the container boundary.

---

## Verification Plan

### Automated Tests (Vitest)
```bash
pnpm typecheck
pnpm lint
pnpm test
```
1. **Confirmation & Deduplication Math (`evaluation.test.ts`):** Tests `critical`, `high`, and `standard` distinct-source weight sums, rolling-window fingerprint grouping, same-source revision updates without weight inflation, and dispatch uniqueness.
2. **Flat Rule Matcher (`rule-matcher.test.ts`):** Verifies strict flat matching including non-match when an event lacks `region` or `metrics[metric]`.
3. **Auth & Membership Boundary (`auth.test.ts`):** Verifies Google OAuth callback provisioning link, `403 ACCESS_NOT_PROVISIONED` rejection for unlisted emails, `member` vs `workspace_admin` vs `ops_admin` RBAC, and strict rejection of Google OAuth sessions on `/api/v1/integrations/*` (and rejection of service tokens on `/api/v1/admin/*`).
4. **API-Driven Integration Lifecycle (`integrations.test.ts`):** Verifies that core evaluation creates `queued` dispatches with zero channel consumers running; that a scoped `email` token cannot claim `slack` dispatches; that concurrent `claim` calls honor `FOR UPDATE SKIP LOCKED` leases; and that `report` handles `sent`, `retryable_failure` backoff, and `permanent_failure` classification.
5. **Polite Polling & Click Tracking (`ingest-and-clicks.test.ts`):** Tests `AbortSignal` timeouts, `ETag`/`304`, `User-Agent`, `429` backoff, `attribution_required` payload enforcement, and `GET /api/v1/alerts/clicks/:clickToken` `302` redirect + CTR calculation.

### Manual & Container Verification
1. Bring up the stack (`docker compose up --build -d`) with `worker-email` and `worker-slack` initially stopped to verify the core pipeline ingests live keyless feeds, confirms events, and queues dispatches independently in the UI.
2. Start `worker-email` and `worker-slack` (authenticating via scoped `SERVICE_API_KEY`s) and verify queued dispatches are claimed over HTTP, formatted, delivered (or captured in local outbox), and acknowledged as `sent`.
3. Follow a tracked `/api/v1/alerts/clicks/:clickToken` link and verify `302` redirect to the canonical source URL and real-time CTR update on the Admin Stats Dashboard.
