# Step 1: Clarified Product & Scope Baseline

## Target Event Categories (v1)

- **Breaking News**
- **Market Movements**
- **Natural Disasters**
- Designed to stay extensible for additional categories, sub-types, and paid/commercial sources later without rewriting core pipelines.

## User Alert Configuration (v1)

- **Filters:** Keyword/topic, entity (such as ticker, company, organization, or hazard type), and region/location.
- **Thresholds:** Numeric or percentage conditions (such as percentage price change, magnitude, or severity score).
- **Cadence:** Real-time alerts by default for time-sensitive events, with schema support ready for future batching/digests or quiet hours.
- **Latency:** Severity-driven defaults (faster for higher severity) with optional user latency overrides rather than heavy per-rule latency knobs.

## Channels & Admin Scope

- **Channels:** Email and Slack initially via a pluggable channel layer for unknown future channels, using rich formatting with linked sources and channel-based Slack opt-in.
- **Admin View:** Supports both **Internal Ops / Support** and **Org / Workspace Admins**, covering source and topic management, per-source `weight` and `default_severity`, licensing metadata, and a stats dashboard.
