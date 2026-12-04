# Sonrisa Pulse Alerts Project — Docs Index & Architecture Overview

## Repository `docs/` Index

- `docs/project-spec-v1.md` — Finalized v1 minimal test-build overview, business/operational goals, confirmation thresholds, and engineering rules.
- `docs/auth-and-integrations.md` — Google OAuth sign-in, pre-provisioned `workspace_members` permissions, and API-driven integration independence.
- `docs/steps/01-product-and-scope.md` — v1 categories, user rules, severity-driven latency, channels, and admin scope.
- `docs/steps/02-event-detection-and-rules.md` — Canonical event model, deduplication, multi-source confirmation, and rule matching.
- `docs/steps/03-free-data-sources.md` — Free feeds across breaking news, market movements, and natural disasters.
- `docs/steps/04-channels-and-admin-view.md` — Pluggable/API-driven channels, Email/Slack adapters, click tracking, and Admin View.
- `docs/stack-and-foundations.md` — Node.js/TypeScript, Express, React/TypeScript, PostgreSQL, queue/worker setup, auth boundaries, and Docker.
- `docs/deliverables.md` — Core project deliverables.
- `docs/order-of-attack.md` — Five-step planning sequence and dependency rationale.

## End-to-End Architecture Summary

1. **Ingest Workers:** Poll configured sources politely with timeouts, conditional headers, rate-limit backoff, and `ops_admin` controls.
2. **Evaluation Workers:** Normalize items into canonical events, group near-duplicates/revisions by `dedupGroupId`, apply three-tier severity/confirmation policies (`critical`, `high`, `standard`), and match flat v1 user rules.
3. **API & Independent Integration Consumers:** Expose alert/dispatch data, click tracking (`GET /api/v1/alerts/clicks/:clickToken`), and admin/rule endpoints (`apps/api`) protected by Google OAuth + `workspace_members` role/workspace guards, while Slack, Email, and future channel consumers authenticate with scoped API/service tokens.

> **Sync Reminder:** Keep repository `docs/` files in sync with [Sonrisa Pulse Alerts Project](https://notebook.google.com/notebook/5dcbb90f-8964-498c-9abd-e8ed1c8cd5fb) whenever specs are updated[cite: 1, 5, 13].
