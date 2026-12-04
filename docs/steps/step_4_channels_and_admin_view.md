# Step 4: Channel Extensibility & Admin View Specification

## 1. Pluggable & API-Driven Channel Architecture

- **API-Driven Independence:** Slack, Email, and future channels consume alert dispatch data and report delivery/failure/click outcomes through API/queue contracts rather than coupling core rule evaluation to channel SDKs.
- **Service Authentication:** Channel consumers authenticate with scoped API keys or service tokens—never user Google OAuth tokens.
- **Standardized Rich Payload:** Email and Slack render a shared `RichAlertPayload` (headline, category, severity, confirmation state, metrics/entities/region, source links, attribution text, timestamp) with no extra per-user formatting toggle.
- **v1 Channels:**
  - **Email (`email`):** HTML + plain-text delivery via transactional email provider SDK, logging delivery/bounce/complaint outcomes.
  - **Slack (`slack`):** Bot token + Block Kit with channel-based opt-in routing (`workspaceId` + `channelId`), treating HTTP 429 (`Retry-After`) as `retryable_failure` and revoked bot/missing channel as `permanent_failure`.
- **Click Tracking:** Source links route through `GET /api/v1/alerts/clicks/:clickToken`, recording events in `link_clicks` before issuing a `302` redirect to support per-source CTR evaluation alongside alert volume, `delay_minutes`, and `weight`.

## 2. Admin View & Access Control

- **Google OAuth + Pre-Provisioned Membership:** Users sign in with Google OAuth; access and roles (`ops_admin`, `workspace_admin`, `member`) come from pre-provisioned `workspace_members` entries.
- **Internal Ops / Support (`ops_admin`):** Manage global sources, weights, `default_severity`, canonical topics, licensing metadata (`license_type`, `attribution_required`, `delay_minutes`, `redistribution_allowed`, `terms_url`), source health/auto-degrade hints, `admin_audit_logs`, and system-wide stats/CTR.
- **Org / Workspace Admin (`workspace_admin`):** Select from ops-enabled global sources (via extensible `workspace_source_configs`), manage workspace topics, configure Slack channel opt-ins and Email targets, and view workspace stats/CTR.
