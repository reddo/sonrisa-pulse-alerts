import { useState } from 'react';
import { createRoute, useNavigate } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellOff, ExternalLink, Pencil, Plus, Send, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { AuthRequiredPrompt } from '@/components/domain/AuthRequiredPrompt';
import { SeverityBadge } from '@/components/domain/SeverityBadge';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { PageLoadingSkeleton } from '@/components/feedback/PageLoadingSkeleton';
import { PageLayout } from '@/components/layout/PageLayout';
import { PageSection } from '@/components/layout/PageSection';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { RuleFormDialog } from '@/features/rules/RuleFormDialog';
import { formatIdentifierLabel } from '@/helpers/format-label';
import { formatThresholdCondition, formatUtcTimestamp } from '@/helpers/format-telemetry';
import { authQueries } from '@/lib/queries/auth.queries';
import { queryKeys } from '@/lib/queries/query-keys';
import {
  rulesMutations,
  rulesQueries,
  type HydratedAlertRule,
} from '@/lib/queries/rules.queries';
import { rootRoute } from './__root';

export const rulesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/rules',
  pendingComponent: () => <PageLoadingSkeleton sections={2} label="Loading alert rules" />,
  component: RulesPage,
});

export function RulesPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: session, isLoading: isSessionLoading } = useQuery(authQueries.session());

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<HydratedAlertRule | null>(null);

  const rulesQuery = useQuery({
    ...rulesQueries.list(),
    enabled: Boolean(session),
  });
  const destinationsQuery = useQuery({
    ...rulesQueries.destinations(),
    enabled: Boolean(session),
  });
  const dispatchesQuery = useQuery({
    ...rulesQueries.dispatches(40),
    enabled: Boolean(session),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ ruleId, enabled }: { ruleId: string; enabled: boolean }) =>
      rulesMutations.update(ruleId, { enabled }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.rules.list() });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Unable to toggle rule');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (ruleId: string) => rulesMutations.remove(ruleId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.rules.all() });
      toast.success('Alert rule deleted');
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Unable to delete rule');
    },
  });

  if (isSessionLoading) {
    return <PageLoadingSkeleton sections={2} label="Checking workspace session" />;
  }

  if (!session) {
    return (
      <AuthRequiredPrompt
        pageTitle="Alert Rules"
        pageDescription="Configure flat matching rules and inspect decoupled alert dispatches."
        onSignIn={() => void navigate({ to: '/login' })}
      />
    );
  }

  const isAdmin =
    session.user.isOpsAdmin || session.activeWorkspace.role === 'workspace_admin';

  function openCreateDialog() {
    setEditingRule(null);
    setDialogOpen(true);
  }

  function openEditDialog(rule: HydratedAlertRule) {
    setEditingRule(rule);
    setDialogOpen(true);
  }

  return (
    <PageLayout
      title="Alert Rules"
      badge={session.activeWorkspace.workspaceName}
      description="Receive real-time alerts when multi-source confirmed event groups match your flat filter criteria."
      actions={
        <Button onClick={openCreateDialog}>
          <Plus data-icon="inline-start" />
          Create Rule
        </Button>
      }
    >
      {rulesQuery.isError ? (
        <ErrorState
          title="Unable to load alert rules"
          message={
            rulesQuery.error instanceof Error
              ? rulesQuery.error.message
              : 'Failed to load workspace rules.'
          }
          onRetry={() => void rulesQuery.refetch()}
        />
      ) : null}

      <PageSection
        title="Workspace Rules"
        description="All specified fields on a rule must match a confirmed group before queuing dispatches."
      >
        {rulesQuery.isLoading ? (
          <PageLoadingSkeleton sections={1} label="Loading rules table" />
        ) : (rulesQuery.data?.rules.length ?? 0) === 0 ? (
          <EmptyState
            icon={BellOff}
            title="No alert rules yet"
            description="Create a flat alert rule to route confirmed events to Email or Slack destinations."
            action={
              <Button onClick={openCreateDialog}>
                <Plus data-icon="inline-start" />
                Create Rule
              </Button>
            }
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Enabled</TableHead>
                <TableHead>Rule</TableHead>
                <TableHead>Flat Filters</TableHead>
                <TableHead>Threshold</TableHead>
                <TableHead>Latency</TableHead>
                <TableHead>Matches</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rulesQuery.data!.rules.map((rule) => {
                const canMutate = isAdmin || rule.createdByUserId === session.user.id;
                return (
                  <TableRow key={rule.id}>
                    <TableCell>
                      <Switch
                        aria-label={`Toggle ${rule.name}`}
                        checked={rule.enabled}
                        disabled={!canMutate || toggleMutation.isPending}
                        onCheckedChange={(checked) =>
                          toggleMutation.mutate({ ruleId: rule.id, enabled: checked })
                        }
                      />
                    </TableCell>
                    <TableCell className="font-medium">{rule.name}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {rule.category ? (
                          <Badge variant="secondary">
                            {formatIdentifierLabel(rule.category)}
                          </Badge>
                        ) : null}
                        {rule.keywordOrTopic ? (
                          <Badge variant="outline">topic: {rule.keywordOrTopic}</Badge>
                        ) : null}
                        {rule.entity ? (
                          <Badge variant="outline">entity: {rule.entity}</Badge>
                        ) : null}
                        {rule.region ? (
                          <Badge variant="outline">region: {rule.region}</Badge>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatThresholdCondition(rule.threshold)}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {rule.latencyOverrideSeconds !== null
                        ? `${rule.latencyOverrideSeconds}s override`
                        : 'Severity default'}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{rule.dispatchesCount}</Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      {canMutate ? (
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Edit ${rule.name}`}
                            onClick={() => openEditDialog(rule)}
                          >
                            <Pencil />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Delete ${rule.name}`}
                            disabled={deleteMutation.isPending}
                            onClick={() => deleteMutation.mutate(rule.id)}
                          >
                            <Trash2 />
                          </Button>
                        </div>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </PageSection>

      <PageSection
        title="Recent Alert Dispatches"
        description="Core evaluation queues dispatches independently of Email or Slack consumers. Click any tracked source link to test 302 click redirects and CTR telemetry."
      >
        {(dispatchesQuery.data?.dispatches.length ?? 0) === 0 ? (
          <EmptyState
            icon={Send}
            title="No dispatches triggered yet"
            description="Once a confirmed event matches an active rule, its RichAlertPayload dispatch appears here immediately—even if channel consumers are offline."
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Status</TableHead>
                <TableHead>Severity</TableHead>
                <TableHead>Headline & Attribution</TableHead>
                <TableHead>Rule / Destination</TableHead>
                <TableHead>Tracked Source Links</TableHead>
                <TableHead>Created</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {dispatchesQuery.data!.dispatches.map((disp) => (
                <TableRow key={disp.id}>
                  <TableCell>
                    <Badge
                      variant={
                        disp.status === 'sent'
                          ? 'default'
                          : disp.status === 'permanent_failure'
                            ? 'destructive'
                            : 'secondary'
                      }
                    >
                      {formatIdentifierLabel(disp.status)}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <SeverityBadge severity={disp.severity} />
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-1">
                      <span className="font-medium">{disp.payloadSnapshot.headline}</span>
                      {disp.payloadSnapshot.attributionLines.length > 0 ? (
                        <span className="text-xs text-muted-foreground">
                          {disp.payloadSnapshot.attributionLines.join(' · ')}
                        </span>
                      ) : null}
                      {disp.errorMessage ? (
                        <span className="text-xs text-destructive">{disp.errorMessage}</span>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs">
                    <div className="flex flex-col gap-0.5">
                      <span className="font-medium">{disp.ruleName}</span>
                      <span className="text-muted-foreground">
                        {disp.destinationLabel} ({formatIdentifierLabel(disp.channelType)})
                      </span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1.5">
                      {disp.payloadSnapshot.sources.map((src) => (
                        <a
                          key={src.sourceId}
                          href={src.trackedUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                        >
                          {src.sourceName}
                          <ExternalLink className="size-3" aria-hidden="true" />
                        </a>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {formatUtcTimestamp(disp.createdAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </PageSection>

      <RuleFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        destinations={destinationsQuery.data?.destinations ?? []}
        editingRule={editingRule}
      />
    </PageLayout>
  );
}
