# Sonrisa Pulse Alerts — Agent & Engineering Guidelines (`AGENTS.md`)

This document is the authoritative engineering handbook and living registry for **Sonrisa Pulse Alerts**. Every AI agent and human contributor **must** read this file before modifying code, adding components, writing helpers, creating routes, or touching schemas.

---

## 1. Workspace Skill Activation Matrix (`.agents/skills/`)

Before writing or refactoring code in any area below, **always read the corresponding `SKILL.md`** (and any referenced rule files) in `.agents/skills/`:

| Context / Task | Skill(s) to Load First | Mandatory Project Conventions |
| --- | --- | --- |
| **Any Zod schema, API input/query/param validation, form validation, or `@sonrisa/shared` contract** | `.agents/skills/zod/SKILL.md` | Project runs **Zod 4** (`zod@^4.x`). Use top-level formats (`z.uuid()`, `z.email()`, `z.url()`, `z.iso.datetime({ offset: true })`, `z.int()`), `{ error: '...' }` (never `{ message }` or `errorMap`), `safeParse` at boundaries, `z.flattenError(err)` for structured errors, `.shape` spread over `.extend()`, and default-free base shapes with `.partial()` for `PATCH` schemas. |
| **Any Node.js backend, worker, CLI script, TypeScript config, error handling, or shutdown logic** | `.agents/skills/node/SKILL.md` | Project runs **Node.js `24.14.0` native type-stripping** (`node` / `node --watch`, **never** `tsx` or `ts-node`). Enforce `import type` (`verbatimModuleSyntax`), `.ts` relative imports (`rewriteRelativeImportExtensions: true`), `as const` objects (no `enum`), no runtime `namespace`, **no constructor parameter properties**, `Error` `{ cause }` chaining, and `close-with-grace` for shutdown. |
| **Express routes, middleware, auth, security headers, or HTTP error handling (`@sonrisa/api`)** | `.agents/skills/mindrally-express-typescript/SKILL.md` + `node` + `zod` | Prefer functional factories over classes. Keep routes thin; validate `body`/`query`/`params` with `validateRequest` or `parseWithSchema`; wrap async routes in `asyncHandler`; throw typed `ApiError`s (`API_ERROR_CODES`); keep `helmet`, `cors`, `rateLimit`, `requestLogger`, and centralized `createApiErrorHandler` active. |
| **Drizzle schemas, relations, migrations, queries, or transactions (`@sonrisa/db`)** | `.agents/skills/drizzle-orm-patterns/SKILL.md` + `postgresql-best-practices` | Define foreign keys with `() => table.col`, maintain `relations()` for every table in `packages/db/src/schema.ts`, export `$inferSelect` / `$inferInsert` row types, index foreign keys and hot filter columns, and wrap **all** multi-table writes (including admin mutations + audit logs) in `db.transaction(async (tx) => ...)`. |
| **PostgreSQL indexing, JSONB, pooling, query performance, or managed DB operations** | `.agents/skills/postgresql-best-practices/SKILL.md` | Attach `pool.on('error')` and timeouts on `pg.Pool`; use `CONCURRENTLY` for live production index operations; never assume `SUPERUSER` or `ALTER SYSTEM` on managed PostgreSQL. |
| **Dockerfiles, `docker-compose.yml`, `.dockerignore`, or container CI checks** | `.agents/skills/docker-development/SKILL.md` | Pin image versions (never `:latest`), bind local ports to `127.0.0.1`, include `healthcheck` with `start_period`, run non-root `USER` in multi-stage app images, never bake secrets into `ENV`/`ARG` layers, and keep `.dockerignore` up to date. |
| **React UI components, JSX, props, hooks, and rendering (`@sonrisa/web`)** | `.agents/skills/react/SKILL.md` + `shadcn` | Single-responsibility functional components, controlled inputs, stable list keys, zero inline object/array prop churn where avoidable, and clean effect teardown. |
| **UI primitives, styling, forms, cards, dialogs, tabs, icons, or Tailwind classes (`@sonrisa/web`)** | `.agents/skills/shadcn/SKILL.md` (`rules/styling.md`, `composition.md`, `forms.md`, `icons.md`) | Config: Radix UI + `lucide-react` + Tailwind CSS v3 (`src/index.css`). **Never** use `space-x-*` or `space-y-*` (use `flex`/`grid` + `gap-*`). Use `size-*` when width === height. Use semantic color tokens (`bg-background`, `text-muted-foreground`, `text-destructive`) — never raw palette colors (`bg-blue-500`) or manual `dark:` color overrides. Icons in `<Button>` use `data-icon="inline-start"` / `"inline-end"` with **no** sizing classes on the icon. Pass icons as component objects (`icon={Inbox}`), never string keys. |
| **Server-state fetching, caching, query keys, mutations, and error recovery (`@sonrisa/web`)** | `.agents/skills/tanstack-query-best-practices/SKILL.md` | Define all keys in `src/lib/queries/query-keys.ts` and all endpoints as `queryOptions(...)` factories in `src/lib/queries/<domain>.queries.ts`. Always invalidate targeted query keys after mutations and use `isPending` + `Spinner` for loading buttons. |
| **Routing, route loaders, preloading, and Query + Router integration (`@sonrisa/web`)** | `.agents/skills/tanstack-integration-best-practices/SKILL.md` | Pass `queryClient` via TanStack Router context (`createRootRouteWithContext<RouterContext>()`). Keep `defaultPreload: 'intent'` and `defaultPreloadStaleTime: 0` so TanStack Query is the single cache authority. Prefetch critical data in route `loader`s via `queryClient.ensureQueryData(...)` and read via `useSuspenseQuery(...)`. |

---

## 2. Reusable Components Policy & Registry (`@sonrisa/web`)

### Mandatory Component Rules

1. **Check This Registry First:** Before building any UI element, check the tables below. Never invent a duplicate layout wrapper, card section, empty state, error banner, or loading skeleton.
2. **Use `shadcn/ui` Before Custom Primitives:** If a component is not yet installed in `apps/web/src/components/ui/`, check `shadcn/ui` first (`pnpm --filter @sonrisa/web dlx shadcn@latest search @shadcn -q "<name>"` and `docs <name>`) and add the official primitive instead of writing custom markup from scratch.
3. **One Component Per File:** Every reusable custom component gets its own dedicated `.tsx` file under `apps/web/src/components/<category>/<ComponentName>.tsx`.
4. **Register Every New Component Here:** Any PR or task that adds or changes a reusable component **must** add/update its entry in the registry below with its path, use cases, and usage instructions.
5. **Component Testing Rule:**
   - **Custom reusable components (`src/components/layout/*`, `src/components/feedback/*`, future domain components):** **MUST** have a co-located `<ComponentName>.test.tsx` file using `renderWithProviders` (`src/test/render-with-providers.tsx`) and pass in `pnpm test`.
   - **Stock `shadcn/ui` primitives (`src/components/ui/*`):** Do **not** write unit tests for unmodified `shadcn/ui` primitives.

### 2.1 Installed `shadcn/ui` Primitives (`apps/web/src/components/ui/`)

| Component | File | When & How to Use |
| --- | --- | --- |
| `Alert`, `AlertTitle`, `AlertDescription` | [alert.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/ui/alert.tsx) | Inline callouts and warnings. For data/mutation errors with retry support, prefer `<ErrorState />`. |
| `Badge` | [badge.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/ui/badge.tsx) | Status pills, category tags, and severity tiers (`variant="default" \| "secondary" \| "destructive" \| "outline"`). Never style raw `<span>` pills manually. |
| `Button` | [button.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/ui/button.tsx) | All interactive buttons/triggers. Place leading/trailing Lucide icons inside with `<Icon data-icon="inline-start" />` and **no** `size-*`/`w-*` class on the icon. |
| `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter` | [card.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/ui/card.tsx) | Surface containers. Always use full composition (`CardHeader` + `CardContent` + optional `CardFooter`); for standard titled page blocks, prefer `<PageSection />`. |
| `Dialog`, `DialogContent`, `DialogHeader`, `DialogFooter`, `DialogTitle`, `DialogDescription` | [dialog.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/ui/dialog.tsx) | Focused modal forms (rule creation/editing, source tuning). Always include `<DialogTitle>`. |
| `DropdownMenu`, `DropdownMenuTrigger`, `DropdownMenuContent`, `DropdownMenuGroup`, `DropdownMenuItem`, `DropdownMenuLabel`, `DropdownMenuSeparator` | [dropdown-menu.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/ui/dropdown-menu.tsx) | Workspace switcher and user account menus. Always wrap `DropdownMenuItem` / `DropdownMenuLabel` inside `DropdownMenuGroup` and omit icon sizing classes. |
| `FieldGroup`, `Field`, `FieldLabel`, `FieldDescription`, `FieldSet`, `FieldLegend` | [field.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/ui/field.tsx) | Canonical form layout primitives. Pair `data-invalid` on `Field` with `aria-invalid` on the form control. |
| `Input` | [input.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/ui/input.tsx) | Controlled single-line text, email, URL, and numeric inputs. |
| `Label` | [label.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/ui/label.tsx) | Base Radix label primitive composed by `FieldLabel`. |
| `Select`, `SelectGroup`, `SelectValue`, `SelectTrigger`, `SelectContent`, `SelectItem`, `SelectLabel` | [select.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/ui/select.tsx) | Dropdown selectors. Always wrap `<SelectItem>` children inside `<SelectGroup>`. |
| `Separator` | [separator.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/ui/separator.tsx) | Horizontal or vertical visual dividers. Never use `<hr>` or `<div className="border-t">`. |
| `Sheet`, `SheetContent`, `SheetHeader`, `SheetFooter`, `SheetTitle`, `SheetDescription` | [sheet.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/ui/sheet.tsx) | Slide-over side panels (e.g., Synthetic Event Simulator). Always include `<SheetTitle>`. |
| `Skeleton` | [skeleton.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/ui/skeleton.tsx) | Fine-grained loading placeholders. Never write custom `animate-pulse` divs; for full-page/section loading, use `<PageLoadingSkeleton />`. |
| `Spinner` | [spinner.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/ui/spinner.tsx) | Loading indicator inside disabled `<Button>` controls (`<Spinner data-icon="inline-start" />`) while `mutation.isPending` is true. |
| `Switch` | [switch.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/ui/switch.tsx) | Boolean settings toggles (rule enablement, workspace source opt-in, channel enablement). |
| `Table`, `TableHeader`, `TableBody`, `TableRow`, `TableHead`, `TableCell` | [table.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/ui/table.tsx) | Structured tabular data across rules, dispatches, sources, topics, members, service keys, stats, and audit logs. |
| `Tabs`, `TabsList`, `TabsTrigger`, `TabsContent` | [tabs.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/ui/tabs.tsx) | Multi-view navigation (Admin Console). Always place `<TabsTrigger>` inside `<TabsList>`. |
| `Textarea` | [textarea.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/ui/textarea.tsx) | Multi-line text inputs (event summaries, notes). |
| `Toaster` | [sonner.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/ui/sonner.tsx) | Mounted once in `src/routes/__root.tsx`. Trigger notifications anywhere via `toast.success(...)` / `toast.error(...)` from `'sonner'`. |

### 2.2 Custom Reusable Components Registry

| Component | File & Test | Use Cases | Instructions & Props |
| --- | --- | --- | --- |
| `AppShell` | [AppShell.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/layout/AppShell.tsx)<br>[AppShell.test.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/layout/AppShell.test.tsx) | Top-level application frame rendered once in `src/routes/__root.tsx`. | Provides sticky brand bar, `navItems` (`{ label, href, isActive }[]`), `environmentBadge`, `headerActions` slot (workspace switcher / user menu), `<Separator />`, and centered `max-w-6xl` `<main>`. Do **not** nest `AppShell` inside individual pages. |
| `PageLayout` | [PageLayout.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/layout/PageLayout.tsx)<br>[PageLayout.test.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/layout/PageLayout.test.tsx) | Mandatory root wrapper for **every** route/page screen (Overview, Live Event Feed, Alert Rules, Admin Console, Sign-In). | Pass `title` (`<h1>`), optional `description`, optional `badge`, and optional `actions` (e.g., primary `<Button>`). Renders header + `<Separator />` + `flex flex-col gap-6` body container. |
| `PageSection` | [PageSection.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/layout/PageSection.tsx)<br>[PageSection.test.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/layout/PageSection.test.tsx) | Standard grouped content card inside a `PageLayout` (tables, filter panels, settings groups, telemetry panels). | Pass `title`, optional `description`, optional header `actions`, optional `footer`, and `children`. Composes shadcn `Card` with `flex flex-col gap-4` content spacing. |
| `EmptyState` | [EmptyState.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/feedback/EmptyState.tsx)<br>[EmptyState.test.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/feedback/EmptyState.test.tsx) | Zero-data or zero-filter-match states across feeds, rules, channels, members, and audit logs. | Pass `icon={LucideIconComponent}` (component reference, **never** a string), `title`, `description`, and optional `action` (`<Button>`). |
| `ErrorState` | [ErrorState.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/feedback/ErrorState.tsx)<br>[ErrorState.test.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/feedback/ErrorState.test.tsx) | Displaying query failures, error boundary fallbacks, or non-toast section errors. | Pass `message`, optional `title`, optional `retryLabel`, and `onRetry={() => refetch()}` (or `reset()` from `QueryErrorResetBoundary`). |
| `PageLoadingSkeleton` | [PageLoadingSkeleton.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/feedback/PageLoadingSkeleton.tsx)<br>[PageLoadingSkeleton.test.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/feedback/PageLoadingSkeleton.test.tsx) | Route `pendingComponent` or Suspense fallback while `ensureQueryData` / `useSuspenseQuery` resolves. | Pass optional `sections` count (default `2`) and accessible `label`. Renders `role="status"` + `aria-busy="true"`. |
| `SeverityBadge` | [SeverityBadge.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/domain/SeverityBadge.tsx)<br>[SeverityBadge.test.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/domain/SeverityBadge.test.tsx) | Rendering `critical`, `high`, or `standard` severity tiers across feeds, dispatches, overview, and outbox. | Pass `severity`. Maps `critical` → `destructive`, `high` → `default`, `standard` → `secondary`. |
| `SourceComplianceBadges` | [SourceComplianceBadges.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/domain/SourceComplianceBadges.tsx)<br>[SourceComplianceBadges.test.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/domain/SourceComplianceBadges.test.tsx) | Displaying source operational health and v1 licensing guardrails in Sources & Governance tables. | Pass `healthStatus`, `delayMinutes`, `redistributionAllowed`, and `attributionRequired`. |
| `WorkspaceHeaderControls` | [WorkspaceHeaderControls.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/domain/WorkspaceHeaderControls.tsx)<br>[WorkspaceHeaderControls.test.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/domain/WorkspaceHeaderControls.test.tsx) | Workspace switcher, effective role badge, and Sign In / Sign Out menu inside `AppShell` `headerActions`. | Pass `session`, `onSwitchWorkspace`, `onLogout`, and `onSignInClick`. |
| `AuthRequiredPrompt` | [AuthRequiredPrompt.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/domain/AuthRequiredPrompt.tsx)<br>[AuthRequiredPrompt.test.tsx](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/components/domain/AuthRequiredPrompt.test.tsx) | Unauthenticated guard screen on protected routes (`/events`, `/rules`, `/admin`). | Pass `pageTitle`, `pageDescription`, and `onSignIn`. Preserves the canonical `PageLayout` + `EmptyState` frame. |

---

## 3. Helper Functions Policy & Registry (`helpers/`)

### Mandatory Helper Rules

1. **Dedicated `helpers/` Folder, One Helper Responsibility Per File:** Pure reusable helper functions live inside the owning package or app's `src/helpers/` directory:
   - Cross-stack pure contract/env helpers → `packages/shared/src/helpers/`
   - Database/crypto/dedup helpers → `packages/db/src/helpers/`
   - Express HTTP/route/audit helpers → `apps/api/src/helpers/`
   - Frontend UI/HTTP/formatting helpers → `apps/web/src/helpers/`
2. **Check Before Writing:** Search the table below before writing any formatting, parsing, hashing, validation, or fetch helper.
3. **Register & Test:** Every new helper file **must** be added to the table below with usage instructions and covered by Vitest unit tests.

### Helper Registry

| Package / App | File | Exported Helper(s) | Instructions & Use Cases |
| --- | --- | --- | --- |
| `@sonrisa/shared` | [parse-port.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/shared/src/helpers/parse-port.ts) | `parsePort(raw, label)` | Parses optional TCP port strings (`1..65535`); throws descriptive `Error` on out-of-range values. Use for CLI/env port resolution. |
| `@sonrisa/shared` | [expand-env-placeholders.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/shared/src/helpers/expand-env-placeholders.ts) | `expandEnvPlaceholders(value, env)` | Interpolates `${VAR}` tokens in URLs/config templates against a `RawEnvMap`. |
| `@sonrisa/db` | [crypto.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/db/src/helpers/crypto.ts) | `sha256Hex`, `generateSessionToken`, `generateServiceApiKey`, `generateClickToken` | Canonical token generation (`spa_sess_...`, `spa_svc_...`) and SHA-256 hashing. Never roll ad-hoc `crypto.randomBytes` formats elsewhere. |
| `@sonrisa/db` | [fingerprint.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/packages/db/src/helpers/fingerprint.ts) | `computeDedupFingerprint`, `getDedupWindowMs` | Category-aware rolling-window deduplication fingerprinting (`natural_disaster` spatial grid, `market_movement` direction, `breaking_news` headline signature). |
| `@sonrisa/api` | [async-handler.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/helpers/async-handler.ts) | `asyncHandler(fn)` | Wraps async Express route handlers so rejected promises forward to `createApiErrorHandler`. Never write manual `try/catch -> next(err)` boilerplate in routes. |
| `@sonrisa/api` | [require-db.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/helpers/require-db.ts) | `requireDb(deps)` | Returns `deps.db` or throws `503 DB_UNAVAILABLE` (`ApiError`). Use at the top of DB-backed Express handlers. |
| `@sonrisa/api` | [parse-with-schema.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/helpers/parse-with-schema.ts) | `parseWithSchema(schema, input, errorCode?)` | Validates `req.body` / `req.query` / config payloads with Zod 4 `safeParse`, throwing a `400` `ApiError` with `z.flattenError` details on failure. |
| `@sonrisa/api` | [http-params.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/helpers/http-params.ts) | `requireParam(req, name)`, `parsePaginationLimit(raw, defaultLimit?, maxLimit?)` | Extracts required trimmed Express route params (`400 BAD_REQUEST` if missing); bounds numeric pagination limits when outside a Zod query schema. |
| `@sonrisa/api` | [audit-admin-mutation.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/api/src/helpers/audit-admin-mutation.ts) | `auditAdminMutation(executor, req, entry)` | Writes immutable `admin_audit_logs` rows using `req.auth` actor metadata. Always pass the active transaction `tx` so the entity write and audit log commit atomically. |
| `@sonrisa/workers` | [backoff.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/workers/src/helpers/backoff.ts) | `parseRetryAfterMs`, `computePoliteBackoffMs`, `deriveSourceHealthStatus` | Computes equal-jitter exponential backoff honoring HTTP `Retry-After` headers and transitions source health (`healthy` → `degraded` → `quarantined`). |
| `@sonrisa/workers` | [topic-entity-extractor.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/workers/src/helpers/topic-entity-extractor.ts) | `matchCanonicalTopics`, `extractTickerAndEntityTokens` | Tags normalized feed text against canonical/workspace `Topic` dictionaries and extracts cashtags, exchange tickers, FX pairs, and macro entities. |
| `@sonrisa/web` | [cn.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/helpers/cn.ts) | `cn(...inputs)` | Conditional Tailwind class merger (`clsx` + `tailwind-merge`). Re-exported from `@/lib/utils` for `shadcn` CLI compatibility. Never concatenate conditional classes with template literals. |
| `@sonrisa/web` | [api-client.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/helpers/api-client.ts) | `fetchApiJson<T>(path, init?)`, `ApiClientError` | Single frontend HTTP wrapper for `/api/v1/*` (`credentials: 'include'`, JSON headers, structured `ApiClientError` with `code` and `fieldErrors`). Never call raw `fetch()` in components or query files. |
| `@sonrisa/web` | [format-label.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/helpers/format-label.ts) | `formatIdentifierLabel(value)` | Formats snake_case / kebab-case contract enums (`breaking_news` → `Breaking News`) for UI badges, selects, and tables. Never write inline `.replace(/_/g, ' ')` in JSX. |
| `@sonrisa/web` | [format-telemetry.ts](file:///Users/reddo/Work/sonrisa-pulse-alerts/apps/web/src/helpers/format-telemetry.ts) | `formatUtcTimestamp`, `formatMetricsSummary`, `formatThresholdCondition` | Deterministic UTC timestamp display (`YYYY-MM-DD HH:mm UTC`), canonical event `metrics` summary formatting, and flat `RuleThreshold` condition display. |

---

## 4. Standard Page Structure & Layout Contract (`@sonrisa/web`)

Every page in `apps/web/src/routes/` **must** follow the same structural and data-loading blueprint so navigation, spacing, headers, loading states, empty states, and error recovery remain identical across the app.

### 4.1 Visual & DOM Hierarchy

```text
RootLayout (src/routes/__root.tsx)
└── <AppShell>
    └── <PageLayout title="..." description="..." badge="..." actions={...}>   <-- Every route component root
        ├── <PageSection title="..." description="..." actions={...}>          <-- 1..N content cards
        │   └── Table / Form (FieldGroup + Field) / Card list / <EmptyState />
        └── <ErrorState /> (when rendering inline section error recovery)
```

### 4.2 Canonical Route + Page Template

```tsx
import { createRoute } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { BellOff, Plus } from 'lucide-react';
import { EmptyState } from '@/components/feedback/EmptyState';
import { PageLoadingSkeleton } from '@/components/feedback/PageLoadingSkeleton';
import { PageLayout } from '@/components/layout/PageLayout';
import { PageSection } from '@/components/layout/PageSection';
import { Button } from '@/components/ui/button';
import { rulesQueries } from '@/lib/queries/rules.queries';
import { rootRoute } from './__root';

export const rulesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/rules',
  loader: async ({ context: { queryClient } }) => {
    await queryClient.ensureQueryData(rulesQueries.list());
  },
  pendingComponent: () => <PageLoadingSkeleton sections={2} label="Loading alert rules" />,
  component: RulesPage,
});

export function RulesPage() {
  const { data } = useSuspenseQuery(rulesQueries.list());

  return (
    <PageLayout
      title="Alert Rules"
      description="Receive real-time alerts when multi-source confirmed events match your criteria."
      actions={
        <Button>
          <Plus data-icon="inline-start" />
          Create Rule
        </Button>
      }
    >
      <PageSection title="Active Rules" description="Flat criteria evaluated on confirmed groups.">
        {data.rules.length === 0 ? (
          <EmptyState
            icon={BellOff}
            title="No alert rules yet"
            description="Create an alert rule to route confirmed events to Email or Slack."
          />
        ) : (
          <div className="flex flex-col gap-3">{/* Rule rows */}</div>
        )}
      </PageSection>
    </PageLayout>
  );
}
```

### 4.3 Non-Negotiable Styling & Layout Invariants

- **Spacing:** Always use `flex flex-col gap-*`, `flex items-center gap-*`, or `grid gap-*`. **`space-x-*` and `space-y-*` are banned.**
- **Dimensions:** Use `size-*` whenever width and height match (`size-5`, `size-9`, `size-10`).
- **Colors & Dark Mode:** Use semantic theme tokens only (`bg-background`, `bg-card`, `text-foreground`, `text-muted-foreground`, `text-destructive`, `border-border`). Never hardcode Tailwind palette utilities (`text-slate-500`, `bg-red-100`) or `dark:*` overrides.
- **Forms:** Use shadcn `FieldGroup` + `Field` + `FieldLabel` + `FieldDescription` with `data-invalid` on `Field` and `aria-invalid` on the input control when building forms.

---

## 5. Cross-Codebase Consistency & Anti-Repetition Guardrails

1. **Contract-First Single Source of Truth (`@sonrisa/shared`):**
   - Never redefine domain unions, constants, request bodies, query filters, or API response shapes in `apps/api`, `apps/web`, or `apps/workers`.
   - Author the Zod 4 schema once in `packages/shared/src/`, derive `Create` / `Update` variants via `.shape`, `.pick()`, `.omit()`, and `.partial()` (on unrefined, default-free base shapes), and export `type Foo = z.infer<typeof FooSchema>`.
2. **Centralized TanStack Query Keys & `queryOptions` (`apps/web/src/lib/queries/`):**
   - Never pass inline `queryKey: ['...']` arrays or write inline `queryFn`s inside components.
   - Register the key in `src/lib/queries/query-keys.ts` and export a `queryOptions(...)` builder in `src/lib/queries/<domain>.queries.ts` so route `loader`s, `useSuspenseQuery`, `useQuery`, and `queryClient.invalidateQueries` all share one definition.
3. **Single Error & Transport Layer:**
   - **Backend:** Throw `ApiError` (`API_ERROR_CODES` in `apps/api/src/errors/api-error.ts`) and let `createApiErrorHandler` serialize the response. Never hand-craft `{ error: '...' }` JSON responses inside route handlers.
   - **Frontend:** Call `fetchApiJson` (`apps/web/src/helpers/api-client.ts`) and inspect `ApiClientError` (`code`, `fieldErrors`, `formErrors`).
4. **Centralized Environment Access (`ENV_KEYS` + `RuntimeEnv`):**
   - Never scatter `process.env.SOME_VAR` or magic `'production'` strings across modules. Register every environment variable name in `ENV_KEYS` (`packages/shared/src/env.ts`) and read via `RuntimeEnv`.
5. **Exported Drizzle Row Types & Transactional Writes (`@sonrisa/db`):**
   - Import named row types (`AlertRuleRow`, `CanonicalEventRow`, `DedupGroupRow`, `AlertDispatchRow`, etc.) from `@sonrisa/db` instead of repeating `typeof table.$inferSelect`.
   - Accept `DbExecutor` (`DbClient | DbTransaction`) in DB/service helpers and wrap every multi-table mutation (especially admin writes + `auditAdminMutation`) in `db.transaction(async (tx) => ...)`.
6. **Custom React Hooks Registry (`apps/web/src/hooks/`):**
   - When stateful UI behavior is needed by 2+ components (e.g., URL filter state sync, debounced input, confirmation dialog state), extract it into `apps/web/src/hooks/use-<name>.ts` (one hook per file), add a unit test, and add a **Custom Hooks Registry** table to this file.
7. **Strict Channel Integration Boundary (`apps/workers/src/integrations/*`):**
   - Notification channel consumers (`email`, `slack`, and future webhook/chat adapters) **must never import `@sonrisa/db` or read `DATABASE_URL`**. They communicate strictly over HTTP (`/api/v1/integrations/dispatches/claim` and `/report`) authenticated with scoped `Bearer spa_svc_...` service tokens.

---

## 6. Verification Checklist Before Completing Any Task

Run and pass all workspace checks before considering any change done:

```bash
# 1. Build all packages and apps
pnpm build

# 2. Run strict TypeScript typechecking across the monorepo
pnpm typecheck

# 3. Run all Vitest unit, contract, API, and custom component suites
pnpm test
```
