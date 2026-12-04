# Tech Stack & Related Foundations

## Core Stack

- **Language & Runtime:** Node.js + TypeScript (strict mode) with shared contracts in `packages/shared`.
- **Backend API:** Express + TypeScript (`apps/api`) with thin routes delegating to typed services and auth/role/workspace middleware.
- **Frontend:** React + TypeScript (`apps/web`) for user alert rules and the tabbed Admin View.
- **Database:** PostgreSQL (Drizzle or Prisma) with `JSONB` for extensible operators/snapshots, plus `users` and `workspace_members` for Google OAuth + pre-provisioned role permissions.
- **Queue & Coordination:** `pg-boss` on PostgreSQL for a lightweight v1 test footprint (or BullMQ + Redis) behind a clean queue abstraction.
- **Workers & Containers:** Separate worker entrypoints (`ingest`, `evaluation`, `delivery`) consuming API/queue contracts independently, packaged with multi-stage `Dockerfile`s and `docker-compose.yml`.

## Security & Auth Boundaries

- **User Auth:** Google OAuth sign-in verified on the Express backend, issuing an app session tied to `userId` and active `workspaceId` after checking pre-provisioned `workspace_members` entries.
- **Integration Auth:** Scoped API keys or service tokens for independent channel/integration consumers.
- **Secrets Hygiene:** Keep OAuth client secrets, API keys, Slack bot tokens, and email SDK credentials in environment variables or a secret manager—never in DB config or git.
