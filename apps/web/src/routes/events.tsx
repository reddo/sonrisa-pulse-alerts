import { useState } from 'react';
import { createRoute, useNavigate } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { ExternalLink, FlaskConical, Radio, RefreshCw } from 'lucide-react';
import {
  ConfirmationStateSchema,
  EventCategorySchema,
  SeveritySchema,
  type ConfirmationState,
  type EventCategory,
  type Severity,
} from '@sonrisa/shared';
import { AuthRequiredPrompt } from '@/components/domain/AuthRequiredPrompt';
import { SeverityBadge } from '@/components/domain/SeverityBadge';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { PageLoadingSkeleton } from '@/components/feedback/PageLoadingSkeleton';
import { PageLayout } from '@/components/layout/PageLayout';
import { PageSection } from '@/components/layout/PageSection';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { EventSimulatorSheet } from '@/features/events/EventSimulatorSheet';
import { formatIdentifierLabel } from '@/helpers/format-label';
import { formatMetricsSummary, formatUtcTimestamp } from '@/helpers/format-telemetry';
import { authQueries } from '@/lib/queries/auth.queries';
import { eventsQueries } from '@/lib/queries/events.queries';
import type { EventGroupsFilterKey } from '@/lib/queries/query-keys';
import { rootRoute } from './__root';

export const eventsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/events',
  pendingComponent: () => <PageLoadingSkeleton sections={2} label="Loading live event feed" />,
  component: EventsPage,
});

const ALL_FILTER = 'all';

export function EventsPage() {
  const navigate = useNavigate();
  const { data: session, isLoading: isSessionLoading } = useQuery(authQueries.session());

  const [categoryFilter, setCategoryFilter] = useState<string>(ALL_FILTER);
  const [stateFilter, setStateFilter] = useState<string>(ALL_FILTER);
  const [severityFilter, setSeverityFilter] = useState<string>(ALL_FILTER);
  const [simulatorOpen, setSimulatorOpen] = useState(false);

  const filters: EventGroupsFilterKey = {
    ...(categoryFilter !== ALL_FILTER ? { category: categoryFilter as EventCategory } : {}),
    ...(stateFilter !== ALL_FILTER
      ? { confirmationState: stateFilter as ConfirmationState }
      : {}),
    ...(severityFilter !== ALL_FILTER ? { severity: severityFilter as Severity } : {}),
    limit: 40,
  };

  const groupsQuery = useQuery({
    ...eventsQueries.groups(filters),
    enabled: Boolean(session),
  });

  if (isSessionLoading) {
    return <PageLoadingSkeleton sections={2} label="Checking workspace session" />;
  }

  if (!session) {
    return (
      <AuthRequiredPrompt
        pageTitle="Live Event Feed"
        pageDescription="Inspect normalized canonical event clusters and multi-source confirmation weights."
        onSignIn={() => void navigate({ to: '/login' })}
      />
    );
  }

  const isAdmin =
    session.user.isOpsAdmin || session.activeWorkspace.role === 'workspace_admin';

  return (
    <PageLayout
      title="Live Event Feed"
      badge="Deduplication & Confirmation"
      description="Rolling-window event clusters grouped by dedupGroupId. Standard events wait for corroborating sources before confirming; critical authoritative events confirm immediately."
      actions={
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void groupsQuery.refetch()}
          >
            <RefreshCw data-icon="inline-start" />
            Refresh
          </Button>
          {isAdmin ? (
            <Button size="sm" onClick={() => setSimulatorOpen(true)}>
              <FlaskConical data-icon="inline-start" />
              Simulate Event
            </Button>
          ) : null}
        </div>
      }
    >
      <PageSection
        title="Filter Event Clusters"
        description="Narrow rolling-window groups by domain category, confirmation state, or severity tier."
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <Field>
            <FieldLabel htmlFor="filter-category">Category</FieldLabel>
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger id="filter-category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value={ALL_FILTER}>All Categories</SelectItem>
                  {EventCategorySchema.options.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {formatIdentifierLabel(cat)}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>

          <Field>
            <FieldLabel htmlFor="filter-confirmation">Confirmation State</FieldLabel>
            <Select value={stateFilter} onValueChange={setStateFilter}>
              <SelectTrigger id="filter-confirmation">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value={ALL_FILTER}>All States</SelectItem>
                  {ConfirmationStateSchema.options.map((st) => (
                    <SelectItem key={st} value={st}>
                      {formatIdentifierLabel(st)}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>

          <Field>
            <FieldLabel htmlFor="filter-severity">Severity Tier</FieldLabel>
            <Select value={severityFilter} onValueChange={setSeverityFilter}>
              <SelectTrigger id="filter-severity">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value={ALL_FILTER}>All Severities</SelectItem>
                  {SeveritySchema.options.map((sev) => (
                    <SelectItem key={sev} value={sev}>
                      {formatIdentifierLabel(sev)}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        </div>
      </PageSection>

      {groupsQuery.isError ? (
        <ErrorState
          title="Unable to load event clusters"
          message={
            groupsQuery.error instanceof Error
              ? groupsQuery.error.message
              : 'Failed to fetch canonical event clusters.'
          }
          onRetry={() => void groupsQuery.refetch()}
        />
      ) : null}

      <PageSection
        title="Canonical Event Clusters"
        description="Each cluster sums distinct-source weights without double-counting revisions from the same source."
      >
        {groupsQuery.isLoading ? (
          <PageLoadingSkeleton sections={1} label="Loading event clusters" />
        ) : (groupsQuery.data?.groups.length ?? 0) === 0 ? (
          <EmptyState
            icon={Radio}
            title="No canonical event clusters yet"
            description="Start the core ingestion worker or use Simulate Event to inject multi-source test events."
            action={
              isAdmin ? (
                <Button onClick={() => setSimulatorOpen(true)}>
                  <FlaskConical data-icon="inline-start" />
                  Simulate Event
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="flex flex-col gap-3">
            {groupsQuery.data!.groups.map((group) => (
              <div
                key={group.id}
                className="flex flex-col gap-3 rounded-lg border bg-card p-4 text-card-foreground"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={
                          group.confirmationState === 'confirmed' ? 'default' : 'outline'
                        }
                      >
                        {formatIdentifierLabel(group.confirmationState)}
                      </Badge>
                      <SeverityBadge severity={group.severity} />
                      <Badge variant="secondary">
                        {formatIdentifierLabel(group.category)}
                      </Badge>
                      {group.region ? (
                        <Badge variant="outline">{group.region}</Badge>
                      ) : null}
                    </div>
                    <h3 className="text-base font-semibold">{group.canonicalTitle}</h3>
                  </div>

                  <div className="flex flex-col items-end gap-1 text-xs text-muted-foreground">
                    <span>
                      {group.distinctSourceCount} source(s) · Combined weight{' '}
                      <strong>{group.combinedWeight}</strong>
                    </span>
                    <span>Updated {formatUtcTimestamp(group.updatedAt)}</span>
                  </div>
                </div>

                <p className="text-xs text-muted-foreground">
                  {formatMetricsSummary(group.latestMetrics)}
                </p>

                {group.events.length > 0 ? (
                  <div className="flex flex-col gap-1.5 rounded-md bg-muted/50 p-3">
                    <span className="text-xs font-medium text-muted-foreground">
                      Corroborating Canonical Reports ({group.events.length})
                    </span>
                    <div className="flex flex-col gap-1">
                      {group.events.map((ev) => (
                        <div
                          key={ev.id}
                          className="flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <Badge variant="outline">
                              {ev.sourceName} (w={ev.sourceWeight})
                            </Badge>
                            <span className="truncate">{ev.title}</span>
                          </div>
                          <a
                            href={ev.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-primary hover:underline"
                          >
                            Source
                            <ExternalLink className="size-3.5" aria-hidden="true" />
                          </a>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </PageSection>

      {isAdmin ? (
        <EventSimulatorSheet open={simulatorOpen} onOpenChange={setSimulatorOpen} />
      ) : null}
    </PageLayout>
  );
}
