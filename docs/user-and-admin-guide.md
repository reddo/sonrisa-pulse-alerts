# Sonrisa Pulse Alerts — User & Admin Guide

Welcome to **Sonrisa Pulse Alerts**, a multi-domain event monitoring, multi-source confirmation, and alerting platform covering **Breaking News**, **Market Movements**, and **Natural Disasters**.

This guide covers day-to-day workflows for **Workspace Members**, **Workspace Admins**, and **Platform Ops Admins**.

---

## Table of Contents

1. [How Sonrisa Pulse Alerts Works](#1-how-sonrisa-pulse-alerts-works)
2. [Roles, Access & Authentication](#2-roles-access--authentication)
3. [User Guide (All Workspace Members)](#3-user-guide-all-workspace-members)
   - [Signing In & Switching Workspaces](#31-signing-in--switching-workspaces)
   - [Platform Overview (`/`)](#32-platform-overview-)
   - [Inspecting the Live Event Feed (`/events`)](#33-inspecting-the-live-event-feed-events)
   - [Creating & Managing Alert Rules (`/rules`)](#34-creating--managing-alert-rules-rules)
   - [Practical Alert Rule Examples](#35-practical-alert-rule-examples)
   - [Tracking Dispatches & Click-Through Links](#36-tracking-dispatches--click-through-links)
4. [Admin Guide (`Workspace Admin` & `Ops Admin`)](#4-admin-guide-workspace-admin--ops-admin)
   - [Testing Rules with the Synthetic Event Simulator](#41-testing-rules-with-the-synthetic-event-simulator)
   - [Sources & Licensing Governance (`/admin` → Sources & Licensing)](#42-sources--licensing-governance-admin--sources--licensing)
   - [Canonical & Workspace Topics (`/admin` → Topics)](#43-canonical--workspace-topics-admin--topics)
   - [Notification Channels, Outbox & Service Keys (`/admin` → Channels & Service Keys)](#44-notification-channels-outbox--service-keys-admin--channels--service-keys)
   - [Pre-Provisioning Workspace Members (`/admin` → Workspace Members)](#45-pre-provisioning-workspace-members-admin--workspace-members)
   - [Pipeline Funnel, Source CTR & Audit Logs (`/admin` → Stats & Audit)](#46-pipeline-funnel-source-ctr--audit-logs-admin--stats--audit)
5. [Troubleshooting & Operational FAQ](#5-troubleshooting--operational-faq)

---

## 1. How Sonrisa Pulse Alerts Works

Unlike basic RSS forwarders that flood channels whenever a headline is syndicated or a preliminary sensor reading fluctuates, Sonrisa Pulse Alerts processes feeds through a **five-stage confirmation and governance pipeline**:

```mermaid
flowchart LR
    A["Public & Commercial Feeds"] --> B["Ingest & Normalize (Canonical Event)"]
    B --> C["Rolling-Window Deduplication (dedupGroupId)"]
    C --> D["Weighted Multi-Source Confirmation"]
    D --> E["Flat Alert Rule Evaluation (queued Dispatches)"]
    E --> F["Decoupled Email / Slack Consumers (Scoped API Key)"]
    F --> G["302 Click Redirect & Source CTR"]
```

### Key Concepts

- **Canonical Event:** Every raw feed item—whether USGS GeoJSON, NOAA CAP-JSON, SEC EDGAR Atom, CoinGecko JSON, or publisher RSS—is normalized into a uniform structure with `category`, `severity`, `topics`, `entities`, numeric `metrics`, `region`, and `geo` coordinates.
- **Rolling-Window Deduplication (`dedupGroupId`):** Related reports within a rolling window (60m for natural disasters, 15m for market movements, 2h for breaking news) are grouped into one cluster so duplicate stories never trigger repeated alerts.
- **Multi-Source Weighted Confirmation:** Every source carries an authority weight (`1–10`). Event clusters remain `unconfirmed` until distinct corroborating sources meet the severity tier's confirmation threshold:

| Severity Tier | Confirmation Requirement | Default Dispatch Latency |
| --- | --- | --- |
| **`critical`** | Confirmed immediately by **1 authoritative source** with `weight >= 8`, **or** distinct-source combined weight `>= 10` | **`0s`** (Immediate) |
| **`high`** | Confirmed when distinct-source combined weight reaches **`>= 8`** | **`30s`** |
| **`standard`** | Requires **`>= 2` distinct sources** **and** combined weight **`>= 6`** | **`120s`** |

- **Decoupled Notification Delivery:** Matching rules write `queued` rows to `alert_dispatches`. Standalone Email and Slack consumers lease and report deliveries over HTTP using scoped `spa_svc_...` service tokens—if Slack or Email is offline or unconfigured, core ingestion and rule evaluation continue uninterrupted.

---

## 2. Roles, Access & Authentication

Access to Sonrisa Pulse Alerts is **invite-only (pre-provisioned)**. Even with a valid Google account, a user can only sign in if their email exists in `workspace_members` (or `BOOTSTRAP_OPS_ADMIN_EMAILS`).

### Role Capabilities Matrix

| Capability | `Member` | `Workspace Admin` | `Platform Ops Admin` |
| --- | :---: | :---: | :---: |
| View Platform Overview (`/`) & Live Event Feed (`/events`) | Yes | Yes | Yes |
| Create, edit, toggle, and delete personal/workspace Alert Rules (`/rules`) | Yes | Yes | Yes |
| View recent Alert Dispatches & open tracked source links | Yes | Yes | Yes |
| Inject synthetic multi-source test events (**Simulate Event** drawer) | — | Yes | Yes |
| Enable or disable global data sources for the active workspace | — | Yes | Yes |
| Create & delete workspace-specific custom Topics | — | Yes | Yes |
| Configure Email & Slack destinations and view Local Dev Outbox | — | Yes | Yes |
| Mint & revoke workspace-scoped Service API Keys (`spa_svc_...`) | — | Yes | Yes |
| Pre-provision, promote/demote, and remove Workspace Members | — | Yes | Yes |
| View workspace Pipeline Funnel & per-source CTR stats | — | Yes | Yes |
| Create/tune **global** Data Sources (`weight`, `defaultSeverity`, licensing metadata) | — | — | Yes |
| Manage **global** Canonical Topics across all workspaces | — | — | Yes |
| Mint **global** cross-workspace Service API Keys | — | — | Yes |
| Inspect immutable **Platform Admin Audit Logs** (`before`/`after` diffs) | — | — | Yes |

> **First-Run Bootstrap:** Before running `pnpm db:seed`, add your email to `BOOTSTRAP_OPS_ADMIN_EMAILS` in `.env`. Seeding automatically provisions your account as both a **Platform Ops Admin** and a **Workspace Admin** of the default workspace.

---

## 3. User Guide (All Workspace Members)

### 3.1 Signing In & Switching Workspaces

1. Open the web dashboard (default `http://localhost:5173`) and click **Sign In** in the top-right header.
2. **Production / Google OAuth Mode:** Click **Continue with Google** to authenticate via Google OAuth 2.0.
3. **Local Development Bypass Mode (`AUTH_DEV_BYPASS=true` in non-production `.env`):** Select a pre-seeded account or enter a provisioned workspace email in the **Local Dev Quick Sign-In** card to sign in without Google Cloud credentials.
4. **Unprovisioned Accounts (`/access-denied`):** If your Google email has not been added to a workspace yet, you will see an **Access Not Provisioned** screen. Ask a Workspace Admin to add your email under **Admin Console → Workspace Members**.
5. **Switching Workspaces:** If you belong to multiple workspaces, use the workspace dropdown in the top header bar to switch your active workspace context. Your active role pill (`Ops Admin`, `Workspace Admin`, or `Member`) updates automatically.

---

### 3.2 Platform Overview (`/`)

The **Platform Overview** home screen provides:

- Quick navigation shortcuts to **Live Event Feed**, **Alert Rules & Dispatches**, and (for admins) the **Admin Console**.
- A live reference of the platform's monitored canonical categories (`Breaking News`, `Market Movement`, `Natural Disaster`) and the active confirmation thresholds and default dispatch latencies for `Critical`, `High`, and `Standard` severities.

---

### 3.3 Inspecting the Live Event Feed (`/events`)

Navigate to **Live Event Feed** in the top navigation bar to inspect normalized real-world event clusters in real time.

- **Filtering Clusters:** Use the **Filter Event Clusters** bar to narrow results by:
  - **Category:** `All Categories`, `Breaking News`, `Market Movement`, or `Natural Disaster`
  - **Confirmation State:** `All States`, `Confirmed` (eligible to trigger alert rules), or `Unconfirmed` (awaiting corroboration)
  - **Severity:** `All Severities`, `Critical`, `High`, or `Standard`
- **Reading an Event Cluster Card:**
  - **Confirmation Badge:** Shows whether the cluster is `Confirmed` or `Unconfirmed`, alongside **Distinct Sources** count and **Combined Weight** (for example, `2 sources · weight 15`).
  - **Normalized Tags & Telemetry:** Displays matched canonical/workspace `topics`, extracted `entities` (tickers like `BTC`, `NVIDIA CORP`, `EUR/USD`, or hazards like `earthquake`), `region`, and structured `metrics` (e.g., `Magnitude: 6.8`, `Pct Change: -6.45`, `Price: 98500`).
  - **Source Link:** Opens the canonical publisher, agency, or filing URL in a new tab.

---

### 3.4 Creating & Managing Alert Rules (`/rules`)

Navigate to **Alert Rules** to define which confirmed events should notify you or your team.

#### Creating or Editing a Rule

1. Click **New Alert Rule** (or click the pencil icon on an existing rule).
2. Complete the flat rule criteria in the modal dialog (**all populated fields are combined with logical `AND`**; leave optional fields blank to match any value):
   - **Rule Name *(required)*:** Descriptive label (e.g., `Major Pacific Rim Earthquakes` or `Crypto +/- 5% Volatility`).
   - **Category:** Restrict to `Natural Disaster`, `Market Movement`, `Breaking News`, or leave as `Any Category`.
   - **Keyword or Topic:** Matches against event title, summary, or normalized topic slugs (case-insensitive, e.g., `seismic-activity`, `interest rate`, `8-k`).
   - **Entity / Ticker:** Matches extracted entities or tickers (e.g., `BTC`, `NVDA`, `NVIDIA CORP`, `EUR/USD`, `tornado`).
   - **Region / Location:** Case-insensitive substring match on the event's geographic region (e.g., `California`, `Japan`, `US`, `Germany`).
   - **Numeric / Percentage Metric Threshold *(optional toggle)*:**
     - Enable the switch to filter on quantitative event `metrics`.
     - **Metric key:** Common keys include `magnitude` (USGS / GDACS / EONET hazards), `pctChange` (crypto/market percentage move), `price` (spot USD price), or `rate` (FX rate).
     - **Operator & Value:** `>=` (`gte`), `>` (`gt`), `<=` (`lte`), `<` (`lt`), or `=` (`eq`) against a numeric threshold (e.g., `magnitude >= 5.5`).
   - **Latency Override (seconds) *(optional)*:** Override the severity tier's default scheduling delay (`0` for immediate delivery up to `3600` seconds). Leave blank to inherit severity defaults (`0s` critical, `30s` high, `120s` standard).
   - **Delivery Destinations *(required)*:** Select one or more enabled workspace Email or Slack destinations. *(If none exist yet, a Workspace Admin can add them under **Admin Console → Channels & Service Keys**.)*
3. Click **Create Rule** (or **Save Changes**).
4. **Pausing or Deleting Rules:** Use the inline **Enabled** toggle switch in the rules table to pause/resume a rule at any time without losing its configuration, or click the trash icon to delete it permanently.

---

### 3.5 Practical Alert Rule Examples

| Use Case | Category | Keyword / Topic | Entity | Region | Metric Threshold |
| --- | --- | --- | --- | --- | --- |
| **Significant West Coast Quakes** | `Natural Disaster` | `seismic-activity` | *(blank)* | `California` | `magnitude >= 5.0` |
| **Sharp Bitcoin Sell-Offs** | `Market Movement` | *(blank)* | `BTC` | *(blank)* | `pctChange <= -5` |
| **NVIDIA Material SEC Filings** | `Market Movement` | `8-k` | `NVIDIA CORP` | `US` | *(off)* |
| **Central Bank Policy Decisions** | `Breaking News` | `central-banks-rates` | *(blank)* | *(blank)* | *(off)* |

---

### 3.6 Tracking Dispatches & Click-Through Links

Below your rules table on `/rules`, the **Recent Alert Dispatches** section displays every alert generated for your workspace:

- **Dispatch Statuses:**
  - `Queued`: Rule matched and confirmation succeeded; waiting for the scheduled latency window or for an Email/Slack consumer to claim it.
  - `Leased`: Currently claimed by an active Email or Slack integration worker.
  - `Sent`: Delivered to Resend / Slack (or captured in the Local Dev Outbox).
  - `Retryable Failure`: Temporary downstream issue (`429` rate limit or `5xx` network error); automatically retried with backoff.
  - `Permanent Failure`: Unrecoverable destination configuration error (e.g., `channel_not_found` in Slack).
  - `Suppressed Licensing`: Blocked automatically because a contributing source has `redistributionAllowed = false`.
- **Tracked Source Links (`Open Source`):** Clicking a dispatch's tracked link (`/api/v1/alerts/clicks/:clickToken`) performs an instant `302` redirect to the authoritative source URL while asynchronously recording click-through engagement for source quality analytics.

---

## 4. Admin Guide (`Workspace Admin` & `Ops Admin`)

Users with `Workspace Admin` or `Platform Ops Admin` permissions see **Admin Console** (`/admin`) in the main navigation bar and **Simulate Event** on `/events`.

### 4.1 Testing Rules with the Synthetic Event Simulator

You can test multi-source confirmation, deduplication, rule thresholds, and channel delivery on demand without waiting for real-world events:

1. Ensure you have at least one **Destination** (in **Admin → Channels & Service Keys**) and one matching **Alert Rule** (in **Alert Rules**).
2. Go to **Live Event Feed** (`/events`) and click **Simulate Event** in the top-right corner.
3. **Test Multi-Source Confirmation (2-Step Walkthrough):**
   - **Step A (Unconfirmed First Report):** Pick a source with `weight < 8` (for example, weight `5`), set **Severity** to `Standard`, keep **Fingerprint Override** set to `demo-cluster-1`, and click **Inject Synthetic Event**. Observe the new cluster appear as **`Unconfirmed`** (`1 source · weight 5`)—no alert dispatches yet!
   - **Step B (Corroborating Second Report):** Open **Simulate Event** again, select a **different** source, keep the **same** `demo-cluster-1` **Fingerprint Override**, and inject again. The cluster transitions to **`Confirmed`** (`2 sources · weight >= 6`) and immediately queues dispatches for matching workspace rules.

---

### 4.2 Sources & Licensing Governance (`/admin` → Sources & Licensing)

#### Workspace Source Opt-In (`Workspace Admin` & `Ops Admin`)

- Each workspace can selectively toggle individual global sources **On** or **Off** in the **Sources & Licensing Matrix** table. Disabling a noisy feed for your workspace stops its events from triggering your workspace's rules without affecting other workspaces.

#### Global Source Tuning & Compliance (`Ops Admin` Only)

- **Inline Weight & Default Severity:** Adjust any source's authority **Weight (`1–10`)** and **Default Severity** (`standard`, `high`, `critical`) and click **Save** to tune confirmation behavior immediately.
- **Registering New Global Feeds:** Use the **Register Global Data Source** form at the bottom of the tab to add new RSS/Atom, GeoJSON, or JSON endpoints along with their licensing terms:
  - `License Type`: `public_domain`, `open_attribution`, `free_api_tos`, or `commercial_restricted`
  - `Attribution Required`: Appends mandatory source attribution text to outgoing Email and Slack payloads.
  - `Delay Minutes`: Displays a `Delayed Xm` operational badge when a feed enforces embargoed/delayed quotes.
  - `Redistribution Allowed`: **Hard compliance guardrail.** If unchecked (`false`), the evaluation engine still records internal telemetry, but automatically suppresses external dispatches with status `suppressed_licensing` so restricted content never leaks externally.
- **Health Status Badges:**
  - `Healthy`: Polling normally (including `304 Not Modified` ETag cache hits).
  - `Degraded`: 3–7 consecutive fetch/parse failures; backing off with exponential jitter.
  - `Quarantined`: 8+ consecutive failures; backed off up to 30 minutes until upstream recovers.

---

### 4.3 Canonical & Workspace Topics (`/admin` → Topics)

Topics map comma-separated keyword dictionaries to a clean slug (e.g., `central-banks-rates` → `interest rate, fed, ecb, fomc, rate cut`) so incoming news and filings are tagged automatically during ingestion:

- **Workspace Topics (`Workspace Admin`):** Scoped solely to your active workspace.
- **Global Canonical Topics (`Ops Admin`):** Shared across all workspaces and applied directly by the background `ingest` worker.

---

### 4.4 Notification Channels, Outbox & Service Keys (`/admin` → Channels & Service Keys)

#### 1. Managing Channel Destinations

Add workspace opt-in targets where alert rules can deliver notifications:

- **Email Destination:** Provide a display label (e.g., `Ops On-Call Email`) and recipient `emailAddress`.
- **Slack Destination:** Provide a display label, **Slack Workspace ID** (e.g., `T01234567`), **Slack Channel ID** (e.g., `C01234567`), and optional `#channel-name`. *(Ensure your Slack Bot has been invited to that channel when using a live `SLACK_BOT_TOKEN`.)*
- If a destination is automatically disabled after a permanent delivery error (such as `channel_not_found`), fix the channel configuration or invite the bot, then toggle its **Enabled** switch back on.

#### 2. Minting & Revoking Scoped Service API Keys (`spa_svc_...`)

Channel consumers (`worker:email`, `worker:slack`, or custom external webhook consumers) authenticate strictly with scoped bearer tokens:

1. Under **Scoped Service API Keys**, enter a descriptive key name (e.g., `Prod Email Consumer`), select the scope preset (`dispatches:email`, `dispatches:slack`, or `events:ingest`), and (if `Ops Admin`) choose whether the key is **Workspace-Scoped** or **Global (All Workspaces)**.
2. Click **Mint Service Key**.
3. **Copy the raw `spa_svc_...` secret immediately**—only its SHA-256 hash and display prefix are stored in PostgreSQL; the plaintext token is never shown again.
4. Click **Revoke** on any key row to invalidate a compromised or retired consumer token immediately.

#### 3. Local Dev Outbox Preview

When running locally with `RESEND_API_KEY` or `SLACK_BOT_TOKEN` left blank, Email and Slack consumers automatically operate in **Zero-Key Local Mode** and record rendered HTML/text previews and Slack Block Kit payloads into the **Local Dev Outbox** table at the bottom of this tab.

---

### 4.5 Pre-Provisioning Workspace Members (`/admin` → Workspace Members)

Because authentication requires pre-provisioned membership:

1. Enter the teammate's Google Workspace / Gmail address under **Provision Workspace Member**.
2. Choose their role:
   - **`Member`:** Can view live events and manage alert rules.
   - **`Workspace Admin`:** Full workspace governance (sources opt-in, topics, channels, service keys, simulator, and member management).
3. Click **Provision Email**. Even if the teammate has never signed in before, their placeholder user record and membership are created immediately so their very first Google OAuth login succeeds.
4. Use the role selector or **Remove** button in the members table to adjust roles or revoke access at any time.

---

### 4.6 Pipeline Funnel, Source CTR & Audit Logs (`/admin` → Stats & Audit)

- **Pipeline Funnel Cards:** Displays workspace-wide conversion across all five stages:
  1. **Raw Events Ingested**
  2. **Deduplicated Clusters** (shows noise compression ratio)
  3. **Confirmed Clusters** (passed multi-source weight verification)
  4. **Dispatches Sent**
  5. **Tracked Clicks** (overall alert CTR)
- **Per-Source Quality & CTR Table:** Compares every data source's weight, operational health, licensing status, total dispatches, total clicks, and **CTR %** so admins can up-weight high-signal sources and down-weight or disable low-engagement feeds.
- **Immutable Admin Audit Logs (`Ops Admin` Only):** Displays a chronological ledger of every administrative mutation (source edits, topic changes, channel creation, service key minting/revocation, member changes) with actor email, timestamp, target entity, and structured JSON summary.

---

## 5. Troubleshooting & Operational FAQ

### I signed in with Google and got `Access Not Provisioned` (`/access-denied`)

- Verify that your exact Google email is listed in `BOOTSTRAP_OPS_ADMIN_EMAILS` in `.env` (and re-run `pnpm db:seed`), **or** sign in as an existing admin and add the email under **Admin Console → Workspace Members**.

### Why is my injected or live event stuck in `Unconfirmed`?

- Check the event's **Severity** and the contributing source's **Weight**:
  - `Standard` events always require **at least 2 distinct sources** and a combined weight `>= 6`.
  - `High` events require combined weight `>= 8`.
  - `Critical` events confirm on a single source only if that source has `weight >= 8` (otherwise combined weight `>= 10`).

### Why did my rule match, but the dispatch status stays `Queued`?

1. **Scheduled Latency Window:** Check `Scheduled For` on `/rules`. `Standard` severity alerts wait `120s` (and `High` alerts wait `30s`) by default unless your rule sets `Latency Override = 0`.
2. **Channel Consumer Not Running:** Core evaluation writes `queued` dispatches, while separate integration consumers deliver them. Start `pnpm dev:worker:email` and/or `pnpm dev:worker:slack` with valid `EMAIL_INTEGRATION_API_KEY` / `SLACK_INTEGRATION_API_KEY` tokens in `.env`.

### Why was my dispatch marked `Suppressed Licensing`?

- At least one contributing source in the confirmed cluster has **`Redistribution Allowed` disabled** (`redistribution_allowed = false`). By design, Sonrisa Pulse Alerts blocks external forwarding for restricted feeds while preserving internal visibility.

### Why are NOAA/NWS or SEC EDGAR feeds returning `403 Forbidden` during live polling?

- Both U.S. government agencies require a descriptive `User-Agent` header containing contact information. Update `POLLING_USER_AGENT` in `.env` (for example, `SonrisaPulseAlerts/0.1 (alerts-ops@yourcompany.com)`) and restart `pnpm dev:worker:ingest`.
