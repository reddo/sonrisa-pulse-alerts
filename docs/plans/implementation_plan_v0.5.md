# Sonrisa Pulse Alerts (v1 Minimal Test Build) — Implementation Plan

## Goal Description
Build the greenfield **Sonrisa Pulse Alerts** v1 Minimal Test Build specified in [project_spec_business_plan_v1.md](file:///Users/reddo/Work/sonrisa-pulse-alerts/docs/project_spec_business_plan_v1.md) and the supporting architecture documents in [docs/](file:///Users/reddo/Work/sonrisa-pulse-alerts/docs).

The v1 build validates end-to-end signal quality across **breaking news**, **market movements**, and **natural disasters** using free public feeds, normalizing heterogeneous payloads into a single **Canonical Event** pipeline with rolling-window deduplication, multi-source weighted confirmation, flat user alert rule matching, pluggable **Email** and **Slack** notification adapters, lightweight click-through rate (CTR) tracking, and a dual-role (`ops_admin` / `workspace_admin`) governance UI—packaged as a low-footprint TypeScript modular monolith on **PostgreSQL + `pg-boss`**.

> [!NOTE]
> **Documentation Sync Reminder:** Per [project_spec_business_plan_v1.md](file:///Users/reddo/Work/sonrisa-pulse-alerts/docs/project_spec_business_plan_v1.md#L3), any refinements we make to `docs/` during or after planning should be mirrored in your **Sonrisa Pulse Alerts Project** Gemini Notebook sources.

---

## User Review Required

> [!IMPORTANT]
> **Locked-In Architecture Choices Reflected in This Plan:**
> - **Monorepo & Package Manager:** `pnpm` workspaces (`packages/shared`, `apps/api`, `apps/web`) on Node.js 24 + TypeScript (`strict: true`).
> - **ORM & Queue:** **Drizzle ORM** (`drizzle-orm` + `postgres`/`pg`) for zero-codegen `JSONB` type safety, paired with **`pg-boss`** behind a `JobQueue` interface so v1 requires **only PostgreSQL** (no Redis container) while keeping a drop-in seam for BullMQ + Redis later.
> - **Strict Pipeline Decoupling:** `evaluation` workers never import Email or Slack SDKs; they persist `alerts` records and enqueue delivery jobs consumed exclusively by `delivery` workers.

---

## Open Questions

Before we start scaffolding code, please confirm or adjust these four practical defaults for the v1 Minimal Test Build:

1. **Authentication & Role Switching in v1 Test Build:**
   - *Proposed default:* Seed demo workspaces and users (`ops_admin`, `workspace_admin`, and standard `member`) with a **Role / Persona Switcher** in the top bar of `apps/web` (passing a signed/demo session header to `apps/api`) so you can test User Rules, Workspace Admin, and Internal Ops workflows side-by-side without setting up OAuth/Auth0 first. Should we use this lightweight persona switcher for v1, or do you want password/JWT login from day one?
2. **ORM Preference (`Drizzle` vs. `Prisma`):**
   - [project_spec_business_plan_v1.md](file:///Users/reddo/Work/sonrisa-pulse-alerts/docs/project_spec_business_plan_v1.md#L69) allows either Drizzle or Prisma. We recommend **Drizzle ORM** for native TypeScript `JSONB` typing (`rule_operators_ext`, `metrics`, `raw_payload`) and shared `pg` pool compatibility with `pg-boss`. Confirm Drizzle, or prefer Prisma?
3. **Out-of-the-Box Free Data Sources (100% Keyless Default Set):**
   - *Proposed default:* Pre-seed **keyless** public adapters enabled out of the box across all 3 categories so `docker compose up` ingests live data immediately with zero API keys required:
     - `natural_disaster`: **USGS Earthquake GeoJSON** (`weight: 9`), **NOAA/NWS Active Alerts CAP/JSON** (`weight: 9`), **NASA EONET** (`weight: 8`), **GDACS RSS/GeoJSON** (`weight: 8`)
     - `market_movement`: **SEC EDGAR Recent Filings** (`weight: 9`, with mandatory `User-Agent`), **CoinGecko / Coinbase Spot Moves** (`weight: 5`), **Frankfurter FX** (`weight: 6`), **Financial News RSS** (`weight: 4`)
     - `breaking_news`: **Publisher/Wire RSS & Atom adapter** (BBC, Reuters/AP-compatible feeds, NPR, etc., `weight: 5`) + **GDELT DOC 2.0 API** (`weight: 4`), plus an optional **NewsData.io** adapter (disabled until `NEWSDATA_API_KEY` is set) and an internal **Synthetic Test Feed** endpoint for deterministic multi-source confirmation demos.
4. **Email Provider & Zero-Key Local Delivery Mode:**
   - *Proposed default:* Use **Resend** (`resend` SDK) for `EmailChannelAdapter` and `@slack/web-api` for `SlackChannelAdapter`, plus a built-in **`console` / local inbox capture mode** (and optional Mailpit container in `docker-compose.yml`) when `RESEND_API_KEY` or `SLACK_BOT_TOKEN` are unset—allowing full end-to-end verification of HTML/Block Kit payloads and `/api/v1/alerts/clicks/:clickToken` redirects locally without live credentials. Does Resend + local fallback work for your setup?

---

## System Architecture & Pipeline Flow

```mermaid
flowchart LR
  subgraph Feeds["External Free Feeds"]
    ND["Natural Disasters\n(USGS, NOAA, EONET, GDACS)"]
    MM["Market Movements\n(SEC EDGAR, Crypto/FX, RSS)"]
    BN["Breaking News\n(RSS/Atom, GDELT)"]
  end

  subgraph Workers["Modular Monolith Workers (apps/api)"]
    ING["ingest worker\nPolite HTTP Poller + Normalizers"]
    EVAL["evaluation worker\nDedup + Weighted Confirmation + Flat Rule Matcher"]
    DEL["delivery worker\nRichAlertPayload + Channel Registry"]
  end

  subgraph Storage["PostgreSQL + pg-boss"]
    PG[("PostgreSQL 16\nsources, dedup_groups, canonical_events,\nalert_rules, alerts, link_clicks, admin_audit_logs")]
    Q[["pg-boss Queues\nevent.evaluate | alert.deliver"]]
  end

  subgraph Channels["Pluggable Channels"]
    EM["Email Adapter\n(HTML + Text + Attribution)"]
    SL["Slack Adapter\n(Block Kit + Channel Opt-In)"]
  end

  subgraph WebApp["Web & REST API"]
    API["Express API\n/api/v1/rules, /admin, /alerts/clicks/:token"]
    UI["React UI (apps/web)\nUser Rules + Dual-Role Admin"]
  end

  Feeds -->|"ETag / If-Modified-Since\nBackoff + User-Agent"| ING
  ING -->|"CanonicalEvent"| PG
  ING -->|"enqueue"| Q
  Q --> EVAL
  EVAL <-->|"dedupGroupId window\nsum distinct weights\nmatch flat rules"| PG
  EVAL -->|"enqueue (severity priority\n+ latency startAfter)"| Q
  Q --> DEL
  DEL --> EM
  DEL --> SL
  UI <--> API
  API <--> PG
  EM -.->|"302 click token"| API
  SL -.->|"302 click token"| API
```

---

## Proposed Changes & Phased Build Strategy

We will execute the build in **6 incremental phases**, following the contract-first rule in [project_spec_business_plan_v1.md](file:///Users/reddo/Work/sonrisa-pulse-alerts/docs/project_spec_business_plan_v1.md#L75).

### Phase 1: Monorepo Foundation & Shared Contracts (`packages/shared`)
Set up the `pnpm` workspace, TypeScript strict base config, shared Zod schemas, domain enums, confirmation threshold policy, and `NotificationChannel` contract before writing any database, API, or UI code.

#### [NEW] [package.json](file:///Users/reddo/Work/sonrisa-pulse-alerts/package.json) & [pnpm-workspace.yaml](file:///Users/reddo/Work/sonrisa-pulse-alerts/pnpm-workspace.yaml)
- Root scripts for `build`, `dev`, `lint`, `typecheck`, `test` (Vitest), and `db:migrate` / `db:seed`.
- Shared [tsconfig.base.json](file:///Users/reddo/Work/sonrisa-pulse-alerts/tsconfig.base.json) with `"strict": true`, `"noUncheckedIndexedAccess": true`, and ES2022 module resolution.

#### [NEW] [packages/shared/src/index.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/shared/src/index.ts)
Exports modular contract files:
- `events.ts`: `EventCategorySchema` (`breaking_news` | `market_movement` | `natural_disaster`), `SeveritySchema` (`critical` | `high` | `standard`), `ConfirmationStateSchema` (`unconfirmed` | `confirmed`), and `CanonicalEventSchema`:
  ```ts
  export interface CanonicalEvent {
    eventId: string;
    dedupGroupId: string;
    sourceId: string;
    sourceName: string;
    sourceUrl: string;
    title: string;
    summary?: string;
    occurredAt: string; // ISO-8601
    ingestedAt: string; // ISO-8601
    category: 'breaking_news' | 'market_movement' | 'natural_disaster';
    topics: string[];
    entities: string[];
    metrics: Record<string, number>; // e.g., { magnitude: 6.2, pctChange: -5.4 }
    region: string | null;
    geo: { lat: number; lon: number } | null;
    severity: 'critical' | 'high' | 'standard';
    sourceWeight: number; // 1..10
    confirmationState: 'unconfirmed' | 'confirmed';
  }
  ```
- `rules.ts`: Flat v1 `AlertRuleSchema` (`keywordOrTopic`, `entity`, `region`, optional `threshold: { metric, operator, value }`, `latencyOverrideSeconds`, `ruleOperatorsExt` reserved `Record<string, unknown>` for v2 boolean trees).
- `sources.ts`: `SourceSchema` including `weight` (`1..10`), `defaultSeverity`, polling cadence, health state, and mandatory licensing fields (`licenseType`, `attributionRequired`, `attributionText`, `delayMinutes`, `redistributionAllowed`, `termsUrl`).
- `channels.ts`: `RichAlertPayload`, `ChannelDestination`, `DeliveryResult` (`sent` | `retryable_failure` | `permanent_failure`), and the `NotificationChannel` interface:
  ```ts
  export interface NotificationChannel {
    readonly channelType: 'email' | 'slack';
    send(payload: RichAlertPayload, destination: ChannelDestination): Promise<DeliveryResult>;
  }
  ```
- `admin.ts`: `AdminRole` (`ops_admin` | `workspace_admin` | `member`), `AuditLogEntry`, `SourceStatsSummary` (raw count, deduped count, confirmed count, alerts sent, clicks, CTR%).

---

### Phase 2: Database Schema, Migrations & Queue Abstraction (`apps/api/src/db` & `apps/api/src/queue`)
Implement relational + `JSONB` schemas in PostgreSQL via Drizzle ORM and wrap `pg-boss` behind a clean queue interface.

#### [NEW] [apps/api/src/db/schema.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/db/schema.ts)
Core tables and constraints:
- `workspaces` & `users` (with `role`: `ops_admin` | `workspace_admin` | `member`).
- `sources`:
  - Operational columns: `id`, `slug`, `name`, `category`, `adapter_type`, `endpoint_url`, `poll_interval_seconds`, `enabled`, `weight` (`CHECK (weight BETWEEN 1 AND 10)`), `default_severity`, `etag`, `last_modified`, `last_polled_at`, `last_success_at`, `consecutive_failures`, `backoff_until`, `health_status`, `adapter_config` (`jsonb` — strictly non-secret parameters).
  - Licensing columns: `license_type`, `attribution_required`, `attribution_text`, `delay_minutes`, `redistribution_allowed`, `terms_url`.
- `workspace_source_configs`: `(workspace_id, source_id)` unique mapping with `enabled` boolean and extensible `config_overrides` (`jsonb`).
- `topics`: Canonical global topics (`workspace_id IS NULL`, managed by `ops_admin`) and workspace-scoped topics (`workspace_id IS NOT NULL`, managed by `workspace_admin`).
- `dedup_groups`: Tracks rolling-window event clusters (`id`, `fingerprint`, `category`, `severity`, `confirmation_state`, `distinct_source_count`, `combined_weight`, `source_weights` `jsonb` map `{ [sourceId]: weight }`, `latest_metrics` `jsonb`, `first_seen_at`, `window_expires_at`, `confirmed_at`).
- `canonical_events`: Stores every normalized event linked to `dedup_group_id` and `source_id`, plus `metrics` (`jsonb`) and `raw_payload` (`jsonb`).
- `channel_destinations`: Workspace Email targets and Slack channel opt-ins (`workspace_id`, `channel_type`, `email_address`, `slack_workspace_id`, `slack_channel_id`, `enabled`).
- `alert_rules` & `alert_rule_destinations`: Flat filter fields, numeric threshold fields, `latency_override_seconds`, `cadence`, and `rule_operators_ext` (`jsonb`).
- `alerts`: Dispatch records with `UNIQUE (rule_id, dedup_group_id, destination_id)` to prevent duplicate notifications when feeds revise an already-alerted `dedupGroupId`.
- `tracked_links` & `link_clicks`: Maps opaque `click_token` values to target source URLs and records non-PII click events (`alert_id`, `event_id`, `source_id`, `rule_id`, `workspace_id`, `channel`, `clicked_at`).
- `admin_audit_logs`: Immutable audit trail (`actor_user_id`, `actor_role`, `entity_type`, `entity_id`, `action`, `before_state`, `after_state`, `created_at`).

#### [NEW] [apps/api/src/queue/queue.interface.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/queue/queue.interface.ts) & [pg-boss.adapter.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/queue/pg-boss.adapter.ts)
- Defines `JobQueue` (`publish(queueName, data, opts)` with `priority`, `startAfter`, `singletonKey`, and `subscribe(queueName, handler)`).
- Queues:
  - `event.evaluate`: Triggered when `ingest` persists a new `CanonicalEvent`.
  - `alert.deliver`: Enqueued by `evaluation` with priority mapped from severity (`critical: 10`, `high: 5`, `standard: 1`) and `startAfter` computed from severity latency defaults (`critical: 0s`, `high: 10s`, `standard: 45s`) or `rule.latencyOverrideSeconds`.

#### [NEW] [apps/api/src/db/seed.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/db/seed.ts)
- Seeds default workspace, demo users (`ops_admin`, `workspace_admin`, `member`), initial keyless sources across all 3 domains with realistic weights and licensing metadata, canonical topics, sample channel destinations, and starter alert rules.

---

### Phase 3: Polite Ingestion Worker & Free Source Adapters (`apps/api/src/ingest`)
Build the resilient HTTP polling harness and domain normalizers.

#### [NEW] [apps/api/src/ingest/http-poller.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/ingest/http-poller.ts)
- Enforces `AbortSignal.timeout(timeoutMs)` on every request.
- Injects compliant `User-Agent` from ` env.POLLING_USER_AGENT` (mandatory for SEC EDGAR & NOAA/NWS).
- Sends `If-None-Match` and `If-Modified-Since` when cached on the `sources` row; short-circuits cleanly on HTTP `304`.
- Applies exponential backoff with full jitter (`min(maxBackoff, base * 2^attempt) * random()`) and honors `Retry-After` on `429` / `5xx`, marking sources `degraded` (3+ consecutive failures) or `quarantined` (10+ failures) for the Ops Admin health view.

#### [NEW] Source Adapters in `apps/api/src/ingest/adapters/`
Each adapter implements `SourceAdapter.fetchAndNormalize(source, httpResult): CanonicalEventDraft[]`:
- `usgs-earthquake.adapter.ts` (`natural_disaster`): Parses USGS GeoJSON features, extracts `magnitude`, coordinates, place/region, maps severity (`mag >= 7.0 -> critical`, `mag >= 5.5 -> high`, else `source.defaultSeverity`), and emits stable earthquake event codes for revision deduplication.
- `noaa-nws.adapter.ts` & `nasa-eonet.adapter.ts` & `gdacs.adapter.ts` (`natural_disaster`): Normalizes active weather/hazard CAP/JSON/RSS alerts into canonical geo/region/hazard entities and severity metrics.
- `sec-edgar.adapter.ts` (`market_movement`): Polls SEC EDGAR recent 8-K / material filing feeds using the required `User-Agent`, extracting ticker/CIK entities and filing item topics.
- `crypto-fx.adapter.ts` (`market_movement`): Polls public CoinGecko/Coinbase & Frankfurter endpoints, computes `pctChange` / `price` metrics, and emits events when significant moves occur.
- `rss-atom.adapter.ts` & `gdelt.adapter.ts` (`breaking_news` & financial RSS): Uses `fast-xml-parser` for RSS 2.0 / Atom feeds and JSON parsing for GDELT, extracting canonical URLs, topics, and named entity/ticker matches against configured topics/dictionaries.
- `synthetic.adapter.ts`: Optional local test adapter / admin-triggerable endpoint to inject multi-source test events for immediate verification of deduplication and confirmation math.

#### [NEW] [apps/api/src/workers/ingest.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/workers/ingest.ts)
- Scheduler loop polling enabled due sources (`now >= last_polled_at + poll_interval_seconds` and `now >= backoff_until`), upserting raw-to-canonical events (skipping exact `(source_id, external_id, updated_hash)` duplicates), and publishing `event.evaluate` jobs.

---

### Phase 4: Deduplication, Weighted Confirmation & Flat Rule Engine (`apps/api/src/evaluation`)
Implement the exact confirmation math and flat matching rules locked in Section 2.A–2.B of the spec.

#### [NEW] [apps/api/src/evaluation/dedup.service.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/evaluation/dedup.service.ts)
- Computes category-aware rolling-window fingerprints:
  - **Natural Disasters:** `hazardType + geoGridBucket(0.5°) + 6h bucket` (or shared agency event root) so USGS magnitude revisions and GDACS/NOAA corroborations merge into one `dedupGroupId`.
  - **Market Movements:** `primarySymbol + moveDirection/filingType + 1h bucket`.
  - **Breaking News:** `normalizedEntitySet + normalizedHeadlineSignature + 6h bucket`.
- Updates `dedup_groups.source_weights` (`Record<sourceId, weight>`) so repeated revisions from the **same** source update `latest_metrics` without double-counting that source's weight.

#### [NEW] [apps/api/src/evaluation/confirmation.service.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/evaluation/confirmation.service.ts)
Pure, unit-tested function implementing the locked-in v1 confirmation thresholds:
- **`critical`:** Confirmed if `maxSingleSourceWeight >= 8` **OR** `combinedWeight >= 10`.
- **`high`:** Confirmed if `combinedWeight >= 10`.
- **`standard`:** Confirmed if `distinctSourceCount >= 2` **AND** `combinedWeight >= 8`.

#### [NEW] [apps/api/src/evaluation/rule-matcher.service.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/evaluation/rule-matcher.service.ts)
- Evaluates active rules in workspaces where at least one contributing source in the `dedupGroupId` is enabled in `workspace_source_configs` (defaulting to enabled for ops-enabled sources unless disabled by `workspace_admin`).
- Enforces **strict flat matching**:
  - Every non-null filter (`category`, `keywordOrTopic`, `entity`, `region`, and `threshold`) must match.
  - If a rule specifies `region` or `threshold` and the event lacks `region` or `metrics[threshold.metric]`, returns `false`.
- Creates `alerts` rows (`status = 'queued'`) and enqueues `alert.deliver` jobs without importing any channel SDKs.

---

### Phase 5: Pluggable Notification Channels & Click Tracking (`apps/api/src/delivery` & `apps/api/src/routes`)
Format `RichAlertPayload`, enforce licensing attribution, dispatch via Email/Slack adapters, and serve click redirects.

#### [NEW] [apps/api/src/delivery/payload-builder.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/delivery/payload-builder.ts)
- Generates opaque `clickToken` rows in `tracked_links` for each contributing source URL (`/api/v1/alerts/clicks/:clickToken`).
- Builds `RichAlertPayload` including severity badge, category, canonical title/summary, key metrics/entities/region, confirmation badge (`Confirmed across N sources · weight W`), mandatory `attributionText` whenever `source.attributionRequired === true`, and a data-delay notice when `source.delayMinutes > 0`.

#### [NEW] [apps/api/src/delivery/adapters/email.adapter.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/delivery/adapters/email.adapter.ts) & [slack.adapter.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/delivery/adapters/slack.adapter.ts)
- **`EmailChannelAdapter`:** Renders clean responsive HTML + plain-text alert emails with tracked source links and licensing attribution; sends via Resend SDK (or structured local outbox capture in dev mode when no key is set).
- **`SlackChannelAdapter`:** Sends Slack Block Kit messages via `chat.postMessage` using `SLACK_BOT_TOKEN` to opted-in `(slackWorkspaceId, slackChannelId)` destinations. Classifies HTTP `429` / `5xx` as `retryable_failure` (re-queued with backoff by `pg-boss`) and `channel_not_found`, `not_in_channel`, `account_inactive`, `invalid_auth` as `permanent_failure` (flagging the destination in Admin UI).

#### [NEW] Express API Routes in `apps/api/src/routes/`
- `GET /api/v1/alerts/clicks/:clickToken`: Looks up `tracked_links`, inserts a non-blocking click telemetry row in `link_clicks` (fire-and-forget error-safe write with zero PII), and responds immediately with `302 Found` to the canonical `source_url`.
- `/api/v1/rules`: CRUD + enable/disable toggle + recent matched alerts for the active workspace/user.
- `/api/v1/events`: Live feed of recent `canonical_events` and `dedup_groups` (showing `unconfirmed` vs `confirmed` state and source weight sums for test transparency).
- `/api/v1/admin/sources`: Global source CRUD, weight/severity tuning, licensing updates (restricted to `ops_admin`, automatically writing `admin_audit_logs` inside the same DB transaction), plus `workspace_source_configs` toggles for `workspace_admin`, and a `POST /api/v1/admin/test-events` endpoint for synthetic confirmation testing.
- `/api/v1/admin/topics`, `/api/v1/admin/channels`, `/api/v1/admin/stats`, `/api/v1/admin/audit-logs`: Role-guarded endpoints backing the Admin tabs.

---

### Phase 6: React Frontend (`apps/web`) & Docker Packaging
Build a crisp, operator-focused React + TypeScript interface and containerize the full stack.

#### [NEW] `apps/web/src/` (Vite + React + TypeScript + Tailwind CSS)
- **Layout & Role Switcher:** Clean navigation between **My Alert Rules**, **Live Event Feed / Simulator**, and **Admin Console**, plus a role selector (`Member`, `Workspace Admin`, `Internal Ops Admin`) for v1 testing.
- **User Alert Rules View (`pages/RulesPage.tsx`):**
  - Rule builder form with category selector, flat keyword/topic, entity, region, numeric/% threshold (`metric`, `operator`, `value`), and optional latency override.
  - Active rules list with match counts and recent dispatched alert previews (including clickable tracked links to test CTR live).
- **Dual-Role Tabbed Admin View (`pages/AdminPage.tsx`):**
  1. **Sources & Licensing Tab:**
     - `ops_admin`: Full source table with enable/disable toggle, inline `weight` (`1–10`) & `default_severity` controls, health status pills (`healthy`, `degraded`, `quarantined`), licensing editor, and **compliance warning badges** (`⚠️ Delayed ${delayMinutes}m`, `🚫 No Redistribution`, `Attribution Required`).
     - `workspace_admin`: Read-only view of global source health/licensing with per-workspace opt-in/out toggles (`workspace_source_configs`).
  2. **Topics Tab:** Global canonical topics (`ops_admin`) and workspace custom topics (`workspace_admin`).
  3. **Channel Opt-Ins Tab:** Configure & test Email targets and Slack (`workspaceId` + `channelId`) opt-in channels, surfacing `permanent_failure` warnings clearly.
  4. **Stats & Governance Dashboard Tab:**
     - Funnel metrics: Raw Ingested Events → Deduplicated Groups → Confirmed Groups → Dispatched Alerts → Link Clicks.
     - Per-source governance table pairing **Alert Volume**, **`weight`**, **`delay_minutes`**, **Health**, and **CTR (%)** so operators can spot noisy low-CTR sources.
     - **Audit Log Viewer** (`ops_admin` only) inspecting `admin_audit_logs` diffs.

#### [NEW] [Dockerfile](file:///Users/reddo/Work/sonrisa-pulse-alerts/Dockerfile), [docker-compose.yml](file:///Users/reddo/Work/sonrisa-pulse-alerts/docker-compose.yml) & [.env.example](file:///Users/reddo/Work/sonrisa-pulse-alerts/.env.example)
- Multi-stage Dockerfile building `packages/shared`, `apps/api` (serving API + `ingest`, `evaluation`, and `delivery` worker commands), and `apps/web`.
- `docker-compose.yml` running `postgres:16-alpine`, `migrate-seed`, `api`, `worker-ingest`, `worker-evaluation`, `worker-delivery`, and `web`—zero secrets committed to Git, all credentials read strictly from `.env`.

---

## Verification Plan

### Automated Tests (Vitest)
We will write comprehensive unit and integration tests across core pipeline invariants:
```bash
pnpm typecheck
pnpm lint
pnpm test
```
Key automated test suites:
1. **Confirmation Policy (`confirmation.service.test.ts`):** Verifies boundary conditions for `critical` (1 source `weight >= 8` vs `weight = 7`, combined `>= 10`), `high` (combined `>= 10`), and `standard` (`>= 2` distinct sources AND combined `>= 8`, ensuring a single `weight = 10` source does *not* auto-confirm `standard` without a second source).
2. **Deduplication & Same-Source Revision Idempotency (`dedup.service.test.ts`):** Verifies that revised USGS earthquake magnitudes join the existing `dedupGroupId`, update `latest_metrics`, do **not** double-count the same `sourceId`'s weight, and do **not** trigger duplicate `alerts` for the same `(rule_id, dedup_group_id, destination_id)`.
3. **Flat Rule Matching (`rule-matcher.service.test.ts`):** Confirms strict flat matching—especially that events missing `region` or `metrics[metric]` fail rules specifying those filters.
4. **Polite HTTP Poller (`http-poller.test.ts`):** Tests timeout aborts, `ETag`/`304` handling, `User-Agent` header injection, and `429`/`503` exponential backoff calculation.
5. **Channel Error Classification & Attribution (`delivery.test.ts`):** Verifies `attribution_required` text injection in Email/Slack payloads, click-token URL rewriting, Slack `429` → `retryable_failure`, and Slack `channel_not_found` → `permanent_failure`.
6. **Audit Logging & RBAC (`admin.routes.test.ts`):** Verifies `workspace_admin` cannot mutate global `sources` weight/licensing and every `ops_admin` mutation appends an `admin_audit_logs` record.

### End-to-End & Container Verification
1. Start the full containerized stack (`docker compose up --build -d`) or local dev stack (`pnpm dev`) against PostgreSQL.
2. Verify database migration + seed completion and confirm live keyless feeds (USGS, NOAA, SEC EDGAR, Crypto/FX, RSS) ingest and normalize events into `canonical_events` and `dedup_groups`.
3. Inject a multi-source synthetic sequence via the simulator/API to observe `unconfirmed` → `confirmed` transition, rule matching, delivery formatting, and `GET /api/v1/alerts/clicks/:clickToken` `302` redirect incrementing per-source CTR on the Admin Stats Dashboard.
