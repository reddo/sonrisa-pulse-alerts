# Sonrisa Pulse Alerts

**Sonrisa Pulse Alerts** is a configurable, multi-domain event monitoring and alerting platform designed to notify teams and users of significant real-world happenings across **Breaking News**, **Market Movements**, and **Natural Disasters**.

Built with a contract-first TypeScript monorepo architecture, the platform normalizes heterogeneous public feeds into a single **Canonical Event** model, suppresses alert spam through rolling-window deduplication and multi-source weighted confirmation, matches flat user alert rules, tracks source click-through engagement (CTR), and keeps downstream notification integrations (**Email**, **Slack**, and future channels) strictly decoupled behind scoped API contracts.

📖 **New to the platform?** Read the [**User & Admin Guide (`docs/user-and-admin-guide.md`)**](./docs/user-and-admin-guide.md) for step-by-step instructions on signing in, inspecting live event clusters, creating alert rules, simulating multi-source events, and managing workspace/platform governance.

---

## Purpose & Core Capabilities (v1 Minimal Test Build)

- **Multi-Domain Monitoring:** Tracks `breaking_news`, `market_movement`, and `natural_disaster` feeds out of the box using 100% free/public data sources (USGS, NOAA/NWS, NASA EONET, GDACS, SEC EDGAR, CoinGecko/Coinbase, Frankfurter FX, RSS/Atom, and GDELT), while keeping schemas and adapters ready for commercial feeds.
- **Deduplication & Multi-Source Confirmation:** Clusters syndicated stories and revised hazard metrics (such as updated seismic magnitudes) under a shared `dedupGroupId` and evaluates distinct-source weights (`1–10`) against severity tiers (`critical`, `high`, `standard`) before triggering alerts.
- **Flat User Alert Rules:** Matches confirmed events against flat filter criteria (category, keyword/topic, entity, region/location, and numeric/percentage thresholds) with severity-driven latency defaults and optional per-rule latency overrides.
- **API-Driven Channel Independence:** Core ingestion, confirmation, and rule evaluation run independently of notification providers. **Email**, **Slack**, and future channel consumers have **zero direct database access**—they authenticate via scoped service tokens (`Bearer spa_svc_...`) and claim/report deliveries over HTTP.
- **Governance, Licensing & CTR Telemetry:** Dual-role Admin Console (`ops_admin` and `workspace_admin`) tracking source health, licensing compliance (`license_type`, `attribution_required`, `delay_minutes`, `redistribution_allowed`), immutable `admin_audit_logs`, and non-blocking `302` click-tracking CTR (`/api/v1/alerts/clicks/:clickToken`).
- **Google OAuth + Pre-Provisioned Access:** Identity verified via Google OAuth on the backend, with workspace access and roles (`member`, `workspace_admin`) enforced via pre-provisioned `workspace_members` entries.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Runtime & Package Manager** | Node.js `24.14.0` (`.nvmrc` + `engine-strict`), `pnpm` `10.33.2` workspaces |
| **Language & Contracts** | TypeScript (`strict: true`, Node 24 native type-stripping), Zod 4 validation schemas (`@sonrisa/shared`) |
| **Backend API** | Express 4 + TypeScript (`@sonrisa/api`), `helmet`, `express-rate-limit`, `close-with-grace`, `google-auth-library` (Google OAuth 2.0) |
| **Frontend Dashboard** | React 18 + Vite + TypeScript (`@sonrisa/web`), Tailwind CSS, **shadcn/ui** (Radix UI + Lucide), TanStack Router + TanStack Query |
| **Database & Queue** | PostgreSQL 16, **Drizzle ORM** (`drizzle-orm` + `drizzle-kit`), **`pg-boss`** behind a queue interface |
| **Workers & Integrations** | Separate TypeScript entrypoints (`@sonrisa/workers`) for core `ingest` / `evaluation` and decoupled `email` (`resend`) / `slack` (`@slack/web-api`) HTTP consumers |
| **Testing & Containers** | Vitest + Supertest, Docker & Docker Compose |

---

## Repository Structure

```text
sonrisa-pulse-alerts/
├── apps/
│   ├── api/          # Express REST API (Google OAuth, Rules, Admin, Click Redirects, Integration Lease API)
│   ├── web/          # React + Vite + Tailwind CSS + shadcn/ui Dashboard
│   └── workers/      # Core pipeline workers (ingest, evaluation) & HTTP channel consumers (email, slack)
├── packages/
│   ├── db/           # Drizzle ORM PostgreSQL schema, migrations, seeders & pg-boss queue wrapper
│   └── shared/       # Shared canonical event, rule, source/licensing, auth & NotificationChannel contracts
├── docs/             # Architecture, business plan & engineering specifications
├── .env.example      # Documented root environment template
├── .nvmrc            # Locked Node.js version (24.14.0)
└── docker-compose.yml
```

---

## Prerequisites (macOS, Windows & Linux)

- **Node.js `24.14.0`** (`.nvmrc` included — use `nvm` on macOS/Linux, or [`nvm-windows`](https://github.com/coreybutler/nvm-windows) / [`fnm`](https://github.com/Schniz/fnm) on Windows)
- **`pnpm` `10.x`** (`corepack enable`)
- **Docker Desktop** (Windows / macOS) or Docker Engine + Compose (Linux) — runs PostgreSQL 16 locally with a persistent named Docker volume (`sonrisa_pgdata`) so data survives restarts and reboots identically on every OS, and also handles production container builds.

---

## Setup & Environment Configuration (`.env`)

### 1. Install Dependencies

```bash
# macOS / Linux (nvm) or Windows (nvm-windows / fnm)
nvm use 24.14.0
pnpm install
```

### 2. Configure `.env` Files

Copy the root environment template to `.env`:

```bash
# macOS / Linux / Git Bash
cp .env.example .env

# Windows (PowerShell)
Copy-Item .env.example .env
```

> **Per-App `.env` Reference:** In monorepo development, services read from the root `.env` automatically. If you run an app standalone or want per-app overrides, reference templates are also provided at:
>
> - `apps/api/.env.example`
> - `apps/workers/.env.example`
> - `apps/web/.env.example` *(public `VITE_*` variables only—never place secrets here)*

Key sections inside `.env`:

1. **PostgreSQL & Core URLs (`DATABASE_URL`, `PORT`, `WEB_ORIGIN`, `API_BASE_URL`):**
   - Defaults match the `docker-compose.yml` PostgreSQL 16 service (`postgres://sonrisa:sonrisa_dev@localhost:5432/sonrisa_pulse`).
   - Because queuing uses `pg-boss` on PostgreSQL, **no Redis or extra containers are required**.
   - Only `apps/api` and the core `ingest`/`evaluation` workers connect to `DATABASE_URL`.
2. **First-Run Workspace & Admin Bootstrap (`BOOTSTRAP_WORKSPACE_NAME`, `BOOTSTRAP_OPS_ADMIN_EMAILS`):**
   - Set `BOOTSTRAP_OPS_ADMIN_EMAILS` to your Google account email (comma-separated if multiple) before running `pnpm db:seed`.
   - This pre-provisions your account with `ops_admin` and `workspace_admin` permissions on first login so you can add other `workspace_members` from the Admin Console.
3. **Google OAuth vs. Local Dev Auth Bypass:**
   - **Standard Google OAuth:** Create an OAuth 2.0 Web Client in Google Cloud Console with Authorized Redirect URI `http://localhost:4000/api/v1/auth/google/callback`, then set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
   - **Local Dev / Offline Testing (`AUTH_DEV_BYPASS`):** Set `AUTH_DEV_BYPASS=true` in local development if you want to sign in directly as a seeded `workspace_members` email before setting up Google OAuth credentials. *(Ignored/blocked automatically when `NODE_ENV=production`.)*
4. **Polite Feed Polling (`POLLING_USER_AGENT`):**
   - Set a descriptive contact string such as `SonrisaPulseAlerts/0.1 (ops@yourdomain.com)`—required by SEC EDGAR and NOAA/NWS fair-use policies.
5. **Independent Channel Consumers (`EMAIL_INTEGRATION_API_KEY`, `SLACK_INTEGRATION_API_KEY`, `RESEND_API_KEY`, `SLACK_BOT_TOKEN`):**
   - `pnpm db:seed` hashes and registers the dev `EMAIL_INTEGRATION_API_KEY` and `SLACK_INTEGRATION_API_KEY` service tokens in PostgreSQL so channel consumers can authenticate against `/api/v1/integrations/dispatches/*`.
   - **Zero-Key Local Mode:** Leave `RESEND_API_KEY` and `SLACK_BOT_TOKEN` blank in local dev to capture formatted HTML/plain-text emails and Slack Block Kit messages in the local outbox without external accounts.

---

## Running the Application Locally

### 1. Start Persistent PostgreSQL (Docker) & Prepare the Database

```bash
# Starts PostgreSQL 16 in the background on port 5432 (works on Windows, macOS & Linux)
docker compose up -d postgres

# Run schema migrations and seed initial sources/workspace/bootstrap admin
pnpm db:migrate
pnpm db:seed
```

> **Database Persistence Across Sessions:**
> `docker-compose.yml` mounts a named Docker volume (`sonrisa_pgdata:/var/lib/postgresql/data`) with `restart: unless-stopped`. Your database data **persists across terminal sessions, `docker compose stop` / `docker compose down`, and OS reboots** on both Windows and macOS. *(Only run `docker compose down -v` if you intentionally want to wipe the volume and start fresh.)*

### 2. Start the Core Services

Run the API and Web Dashboard in separate terminals (ports default to `PORT=4000` and `WEB_PORT=5173` from `.env`, and can also be overridden directly in the terminal command on Windows, macOS, or Linux):

```bash
# Terminal 1 — Express REST API (default http://localhost:4000)
pnpm dev:api
# Or override port / allowed web port directly via CLI flags:
pnpm dev:api -- --port 4001 --web-port 5174

# Terminal 2 — React + Vite Dashboard (default http://localhost:5173)
pnpm dev:web
# Or override Vite port directly via CLI flags:
pnpm dev:web -- --port 5174
```

### 3. Start Background Workers (Optional / Modular)

Core pipeline workers and channel integration consumers run independently—you can run the core pipeline even with Email and Slack consumers stopped:

```bash
# Core ingestion & rule evaluation workers
pnpm dev:worker:ingest
pnpm dev:worker:evaluation

# Independent HTTP channel consumers (authenticate via scoped service tokens)
pnpm dev:worker:email
pnpm dev:worker:slack
```

---

## Building, Typechecking & Testing

```bash
# Build all shared packages and applications
pnpm build

# Run strict TypeScript checks across the entire workspace
pnpm typecheck

# Run all Vitest unit and integration suites
pnpm test
```

---

## Documentation & Spec Sync

Detailed architectural, product, and operational guides live in [`docs/`](./docs):

- [**`docs/user-and-admin-guide.md`**](./docs/user-and-admin-guide.md) — End-to-end User & Admin Guide (roles, live feeds, flat alert rules, synthetic event simulator, sources & licensing governance, channels, service keys, and troubleshooting)
- [`docs/project_spec_business_plan_v1.md`](./docs/project_spec_business_plan_v1.md) — Product overview, confirmation policy, licensing guardrails, and engineering rules
- [`docs/auth-and-integrations.md`](./docs/auth-and-integrations.md) — Google OAuth + `workspace_members` RBAC and API-driven channel independence
- [`docs/index_and_architecture_overview.md`](./docs/index_and_architecture_overview.md) & [`docs/stack_and_foundations.md`](./docs/stack_and_foundations.md)

> **Reminder:** Whenever `docs/` files are updated in this repository, mirror those updates in the **Sonrisa Pulse Alerts Project** Gemini Notebook sources.
