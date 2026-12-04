import { createRoute, useNavigate } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, BellRing, Radio, Shield } from 'lucide-react';
import {
  CONFIRMATION_THRESHOLDS,
  EventCategorySchema,
  SEVERITY_DEFAULT_LATENCY_SECONDS,
  SeveritySchema,
} from '@sonrisa/shared';
import { SeverityBadge } from '@/components/domain/SeverityBadge';
import { PageLayout } from '@/components/layout/PageLayout';
import { PageSection } from '@/components/layout/PageSection';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatIdentifierLabel } from '@/helpers/format-label';
import { authQueries } from '@/lib/queries/auth.queries';
import { rootRoute } from './__root';

export const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: HomeOverviewPage,
});

export function HomeOverviewPage() {
  const navigate = useNavigate();
  const { data: session } = useQuery(authQueries.session());

  const isAdmin = Boolean(
    session &&
      (session.user.isOpsAdmin || session.activeWorkspace.role === 'workspace_admin'),
  );

  return (
    <PageLayout
      title="Platform Overview"
      badge="v1 Minimal Build"
      description="Multi-domain event monitoring across breaking news, market movements, and natural disasters with weighted multi-source confirmation and decoupled API-driven notification channels."
      actions={
        session ? (
          <Button onClick={() => void navigate({ to: '/rules' })}>
            <BellRing data-icon="inline-start" />
            Manage Alert Rules
          </Button>
        ) : (
          <Button onClick={() => void navigate({ to: '/login' })}>
            Sign In
            <ArrowRight data-icon="inline-end" />
          </Button>
        )
      }
    >
      <PageSection
        title="Workspace Navigation"
        description={
          session
            ? `Signed in to ${session.activeWorkspace.workspaceName} as ${session.user.email}.`
            : 'Sign in with a pre-provisioned Google account to configure alert rules, inspect live feeds, or manage sources.'
        }
      >
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" onClick={() => void navigate({ to: '/events' })}>
            <Radio data-icon="inline-start" />
            Live Event Feed
          </Button>
          <Button variant="outline" onClick={() => void navigate({ to: '/rules' })}>
            <BellRing data-icon="inline-start" />
            Alert Rules & Dispatches
          </Button>
          {isAdmin ? (
            <Button variant="outline" onClick={() => void navigate({ to: '/admin' })}>
              <Shield data-icon="inline-start" />
              Admin Console
            </Button>
          ) : null}
        </div>
      </PageSection>

      <PageSection
        title="Monitored Event Categories"
        description="Canonical event domains normalized across free public feeds before deduplication and confirmation."
      >
        <div className="flex flex-wrap gap-2">
          {EventCategorySchema.options.map((category) => (
            <Badge key={category} variant="secondary">
              {formatIdentifierLabel(category)}
            </Badge>
          ))}
        </div>
      </PageSection>

      <PageSection
        title="Confirmation Severity Tiers"
        description="Distinct-source weight thresholds (1–10 per source) and default dispatch latencies."
      >
        <div className="grid gap-4 sm:grid-cols-3">
          {SeveritySchema.options.map((severity) => (
            <div
              key={severity}
              className="flex flex-col gap-2 rounded-lg border bg-card p-4 text-card-foreground"
            >
              <div className="flex items-center justify-between gap-2">
                <SeverityBadge severity={severity} />
                <span className="text-xs text-muted-foreground">
                  Default delay: {SEVERITY_DEFAULT_LATENCY_SECONDS[severity]}s
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                {severity === 'critical'
                  ? `Confirmed immediately on 1 source (weight ≥ ${CONFIRMATION_THRESHOLDS.critical.singleAuthoritativeWeight}) or combined weight ≥ ${CONFIRMATION_THRESHOLDS.critical.combinedWeight}.`
                  : severity === 'high'
                    ? `Confirmed when distinct-source combined weight ≥ ${CONFIRMATION_THRESHOLDS.high.combinedWeight}.`
                    : `Requires ≥ ${CONFIRMATION_THRESHOLDS.standard.minDistinctSources} distinct sources and combined weight ≥ ${CONFIRMATION_THRESHOLDS.standard.combinedWeight}.`}
              </p>
            </div>
          ))}
        </div>
      </PageSection>
    </PageLayout>
  );
}
