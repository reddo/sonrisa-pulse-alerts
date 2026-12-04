# Authentication (Google OAuth) & API-Driven Integrations (v1 Minimal)

## 1. API-Driven Integration Independence

- **Decoupled Consumers:** Slack, Email, and any future notification channels (webhooks, Teams, SMS, push) act as independent consumers of the API/queue contract rather than being wired directly into core event ingestion or rule evaluation.
- **Core API & Event Flow:** Core workers normalize events, evaluate deduplication/confirmation and user rules, produce alert/dispatch records, and expose API endpoints for pulling/acknowledging deliveries, reporting delivery/bounce/failure states, and tracking clicks (`GET /api/v1/alerts/clicks/:clickToken`).
- **Consumer Credentials:** Integration workers/services authenticate using scoped API keys or service tokens—never user Google OAuth tokens.

## 2. Google OAuth & Pre-Provisioned Membership

- **Authentication vs. Authorization:** Google OAuth verifies user identity/email; authorization and roles live in PostgreSQL (`users` and `workspace_members`).
- **Pre-Provisioned Access (v1 Minimal):** An admin pre-populates a user's Google email and role (`member` or `workspace_admin`) in `workspace_members`. No invite tokens or email invite flows are needed in v1.
- **Sign-In Flow:**
  1. User authenticates via Google OAuth; the Express backend (`apps/api`) verifies the Google identity/email.
  2. If matching `workspace_members` rows exist, the backend links/creates the `users` record and issues an app session bound to `userId` and the active `workspaceId`.
  3. If no workspace membership exists yet, access is denied with a clear prompt asking an admin to add their email to a workspace.
- **Role & Route Enforcement:**
  - `ops_admin`: Platform-level access (global sources, weights, `default_severity`, licensing metadata, audit logs, system stats), assigned via DB/allowlist rather than self-service login.
  - `workspace_admin`: Manages workspace rules, selects from ops-enabled sources (`workspace_source_configs`), manages workspace topics, and configures Slack channel opt-ins and Email targets for that workspace.
  - `member`: Manages their own alert rules and views accessible workspace alerts/metrics.
  - Express middleware enforces authentication, active `workspaceId` context, role checks, and resource ownership on protected and `/api/v1/admin/...` routes.

## Doc Sync Reminder

Whenever you update specs or architecture decisions in the repo `docs/` folder, update the corresponding Gemini Notebook source so both stay in sync.
