# Sonrisa Pulse Alerts Project — Application Overview, Business Plan & Engineering Specification (v1 Minimal Test Build)

> **Documentation Sync Reminder:** Keep the repository `docs/` folder in sync with the sources in your **Sonrisa Pulse Alerts Project** Gemini Notebook whenever any changes, architectural updates, or spec refinements are made to the docs in the future.

---

## 1. Purpose & Business Plan

The **Sonrisa Pulse Alerts Project** is a configurable, multi-domain event monitoring and alerting platform built to notify users of significant real-world happenings across **breaking news**, **market movements**, and **natural disasters**, while keeping the architecture extensible for future categories, rules, and notification channels.

### Strategic & Operational Objectives (v1 Test Build)

- **Validate End-to-End Signal Quality:** Prove that heterogeneous external feeds can be normalized, deduplicated, verified across sources, matched against user rules, and delivered reliably without alert spam.
- **Free-First Cost Discipline:** Operate v1 exclusively on free/public APIs and feeds while keeping database schemas, adapters, and admin controls ready for paid/commercial providers once validated.
- **Minimalist Test Footprint:** Optimize for fast local/containerized execution and low infrastructure overhead rather than premature horizontal scaling.
- **Governance & Feedback Loop:** Give internal operators and workspace admins visibility into source health, licensing terms, and link click-through engagement (CTR) to tune or retire noisy feeds early.

---

## 2. Locked-In Product & Architecture Decisions

### A. Scope & User Alert Rules (v1 Minimal)

- **v1 Event Categories:** `breaking_news`, `market_movement`, `natural_disaster` (extensible for future categories/sub-types).
- **Rule Matching (Simple Flat Matching — No `AND`/`OR` Boolean Trees in v1):**
  - Each v1 rule defines flat filter criteria: **keyword/topic**, **entity** (ticker, company, organization, hazard type), and/or **region/location**, plus an optional **numeric/percentage threshold** (e.g., `%` price change, seismic magnitude, severity score).
  - All specified fields on a rule must match an event; if a rule specifies a numeric threshold or region and an incoming event lacks that field, the event does not match that rule (extensible `JSONB` operator schemas remain available for v2).
- **Cadence & Latency:**
  - **Real-time delivery** by default (schema extensible for future digests/quiet hours).
  - **Severity-driven latency defaults** (faster dispatch for higher severity) with an **optional per-rule user latency override**.

### B. Canonical Event Pipeline, Deduplication & Confirmation Policy

All ingestion workers normalize raw payloads into a single category-agnostic **Canonical Event** structure before deduplication, confirmation, and rule matching:

- **Canonical Event Fields:** `eventId`, `dedupGroupId`, `sourceId`, `sourceName`, `sourceUrl`, `occurredAt`, `ingestedAt`, `category`, `topics[]`, `entities[]`, `metrics` (numeric/% values), `region` / geo coordinates, `severity` (`critical` | `high` | `standard`), `sourceWeight`, and `confirmationState` (`unconfirmed` | `confirmed`).
- **Deduplication:** Group near-identical reports or feed revisions (e.g., syndicated news or revised USGS earthquake magnitudes) under a shared `dedupGroupId` within a rolling time window so updates enrich existing event groups rather than spamming duplicate alerts.
- **v1 Weight & Confirmation Thresholds (Simple & Tunable):**
  - Assign each source a `weight` from **`1` to `10`** (e.g., `8–10` for authoritative primary feeds like USGS, NOAA/NWS, SEC EDGAR; `3–5` for standard news/crypto feeds; `1–2` for noisy aggregators).
  - Sum distinct-source weights within a `dedupGroupId` against severity-tier confirmation rules:
    - **`critical`:** Confirmed immediately on **1 authoritative source (`weight >= 8`)** OR **combined weight `>= 10`** (preserves extreme urgency).
    - **`high`:** Confirmed when **combined weight `>= 10`** (either 1 high-trust source `weight >= 10` or 2+ corroborating sources).
    - **`standard`:** Requires **2+ distinct sources** AND **combined weight `>= 8`** before triggering alerts.

### C. Data Sources & Licensing Guardrails (v1 Test Build)

- **Free Candidate Feeds by Domain:**
  - **Breaking News:** Publisher/wire RSS & Atom feeds, GDELT, free-tier news APIs (e.g., NewsData.io, World News API).
  - **Market Movements:** SEC EDGAR API (with mandatory `User-Agent` header), public crypto/FX endpoints (CoinGecko, Coinbase/Kraken, Frankfurter), free equity snapshot feeds, and financial news RSS.
  - **Natural Disasters:** USGS Earthquake GeoJSON/FDSN, GDACS, NOAA/NWS API & CAP feeds, NASA EONET.
- **Licensing & Compliance Handling (Minimal v1):**
  - Store `license_type`, `attribution_required`, `delay_minutes`, `redistribution_allowed`, and `terms_url` on every source in PostgreSQL.
  - For the minimal v1 test build, **enforce attribution text in payloads** when `attribution_required = true` and **surface clear UI compliance badges/warnings** for `delay_minutes > 0` or `redistribution_allowed = false` rather than building complex automated redistribution blockers.

### D. Pluggable Notification Channels & Click Tracking

- **Channel Abstraction:** Rule matching enqueues dispatch jobs; channel workers format a standardized `RichAlertPayload` (no per-user formatting toggles) and invoke the registered `NotificationChannel` adapter (`send(payload, destination)`).
- **v1 Adapters:**
  - **Email (`email`):** Transactional email SDK (e.g., Resend/Postmark/SendGrid) sending HTML + plain-text alerts with linked sources and attribution, logging delivery/bounce status.
  - **Slack (`slack`):** Slack App bot token (`chat.postMessage`) using **Block Kit** and **channel-based opt-in** routing (`workspaceId` + `channelId`), classifying HTTP `429` as `retryable_failure` and revoked/missing channel errors as `permanent_failure`.
- **Light Click Tracking:** Route source URLs through `GET /api/v1/alerts/clicks/:clickToken`, recording non-blocking events in `link_clicks` (`alert_id`, `event_id`, `source_id`, `rule_id`, `workspace_id`, `channel`) and issuing a `302` redirect.

### E. Dual-Role Admin View

- **Internal Ops / Support (`ops_admin`):** Add/edit/enable/disable global sources, tune `weight` and `default_severity`, manage canonical topics, maintain licensing metadata, view `admin_audit_logs`, and monitor system-wide health, dedup/confirmation rates, and per-source CTR.
- **Org / Workspace Admin (`workspace_admin`):** Select from ops-enabled sources (via extensible `workspace_source_configs`), manage workspace topics, configure Slack channel opt-ins and Email targets, and view workspace trigger/delivery/CTR stats.

---

## 3. Developer & Agent Implementation Guidelines

### Tech Stack & Minimal Test Deployment

- **Language & Monorepo:** Node.js + TypeScript (`strict: true`) with a shared contract package (`packages/shared`) exporting canonical event, rule, source/licensing, and `NotificationChannel` types.
- **Backend API:** Express + TypeScript (`apps/api`) with thin REST route handlers (`/api/v1/rules`, `/api/v1/admin/...`, `/api/v1/alerts/clicks/:clickToken`) delegating to typed services.
- **Frontend UI:** React + TypeScript (`apps/web`) covering User Alert Rules and the tabbed Admin View (Sources & Licensing, Topics, Channel Opt-Ins, Stats Dashboard).
- **Database & Queue (Minimal Footprint):**
  - **PostgreSQL** with Drizzle or Prisma (`JSONB` for extensible rule operators and raw payload snapshots).
  - **`pg-boss`** on PostgreSQL (recommended for v1 minimal test version to avoid running a separate Redis container, wrapped behind a queue interface so BullMQ + Redis can swap in later if needed).
- **Workers & Packaging:** Modular monolith with separate worker entrypoints (`ingest`, `evaluation`, `delivery`) packaged in Docker / `docker-compose.yml`.

### Engineering Rules for Contributors & AI Agents

1. **Keep Docs & Notebook Synced:** Whenever changes are made to `docs/` in the repository, mirror those updates in the **Sonrisa Pulse Alerts Project** Gemini Notebook sources so both stay aligned.
2. **Contract-First Development:** Define and update shared DTOs, enums, and Zod validation schemas in `packages/shared` before writing API routes, workers, or UI forms.
3. **Never Couple Rule Evaluation to Channel SDKs:** Rule evaluation writes dispatch records/jobs; only delivery workers import Email or Slack SDKs.
4. **Polite & Resilient Polling:** Every HTTP poller must enforce timeouts (`AbortSignal`), respect per-source poll intervals, send `ETag` / `If-Modified-Since` headers where supported, include a compliant `User-Agent` (mandatory for SEC EDGAR), and apply exponential backoff with jitter on `429`/`5xx`.
5. **No Secrets in DB Config or Git:** Store all API keys, Slack tokens, and email provider credentials in environment variables—never in `sources` metadata or `JSONB` columns.
6. **Audit Every Admin Mutation:** Any change to source enablement, `weight`, `default_severity`, or licensing metadata must append a record to `admin_audit_logs`.
