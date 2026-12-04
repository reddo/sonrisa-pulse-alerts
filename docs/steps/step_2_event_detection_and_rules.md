# Step 2: Event Detection & Rule Evaluation Design

## Canonical Event Model

Raw incoming items are normalized into a category-agnostic canonical event structure containing:

- Event ID and deduplication group ID (`dedup_group_id`)
- Source metadata and source URLs
- Timestamps (published/observed/ingested)
- Category, topics, and entities
- Numeric/percentage metrics and geo/region data
- Severity tier (`Critical`, `High`, `Standard`), source `weight` contribution, and confirmation state

## Deduplication & Multi-Source Confirmation Flow

1. **Normalize:** Map raw source payloads into the canonical event format.
2. **Deduplicate:** Group near-identical reports or revisions (same entity/location/topic within a time window) under `dedup_group_id` so minor refreshes do not spam duplicate alerts.
3. **Evaluate Confirmation & Severity:** Combine source `weight`, configured source `default_severity`, and multi-source agreement to decide when an event reaches confirmed status and which severity tier (`Critical`, `High`, `Standard`) applies.
4. **Match Rules:** Evaluate active user alert rules (filters + numeric/percentage thresholds stored with extensible JSONB operators) against eligible/confirmed events.
5. **Route & Deliver:** Dispatch rich notifications (with source links) to matching Email targets and opted-in Slack channels according to severity-driven latency defaults and any optional user override.
