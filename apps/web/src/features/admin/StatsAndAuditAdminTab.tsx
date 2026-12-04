import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, ScrollText } from 'lucide-react';
import type { AdminStatsScope } from '@sonrisa/shared';
import { SourceComplianceBadges } from '@/components/domain/SourceComplianceBadges';
import { EmptyState } from '@/components/feedback/EmptyState';
import { PageLoadingSkeleton } from '@/components/feedback/PageLoadingSkeleton';
import { PageSection } from '@/components/layout/PageSection';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatIdentifierLabel } from '@/helpers/format-label';
import { formatUtcTimestamp } from '@/helpers/format-telemetry';
import { adminQueries } from '@/lib/queries/admin.queries';

export interface StatsAndAuditAdminTabProps {
  isOpsAdmin: boolean;
}

export function StatsAndAuditAdminTab({ isOpsAdmin }: StatsAndAuditAdminTabProps) {
  const [scope, setScope] = useState<AdminStatsScope>('workspace');
  const effectiveScope: AdminStatsScope = isOpsAdmin ? scope : 'workspace';

  const statsQuery = useQuery(adminQueries.stats(effectiveScope));
  const auditQuery = useQuery({
    ...adminQueries.auditLogs(80),
    enabled: isOpsAdmin,
  });

  const funnel = statsQuery.data?.funnel;

  const funnelMetrics = [
    { label: 'Raw Events', value: funnel?.rawEventsCount ?? 0, desc: 'Normalized feed items' },
    {
      label: 'Dedup Clusters',
      value: funnel?.dedupGroupsCount ?? 0,
      desc: 'Rolling-window groups',
    },
    {
      label: 'Confirmed Groups',
      value: funnel?.confirmedGroupsCount ?? 0,
      desc: 'Passed weight policy',
    },
    {
      label: 'Queued / Sent',
      value: `${funnel?.dispatchesQueuedCount ?? 0} / ${funnel?.dispatchesSentCount ?? 0}`,
      desc: `${funnel?.dispatchesFailedCount ?? 0} failed`,
    },
    {
      label: 'Tracked Link Clicks',
      value: funnel?.totalLinkClicksCount ?? 0,
      desc: '302 redirect engagement',
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageSection
        title="Signal Funnel & Delivery Overview"
        description="End-to-end telemetry from raw source ingestion through deduplication, confirmation, dispatch, and user click engagement."
        actions={
          isOpsAdmin ? (
            <div className="w-44">
              <Select
                value={scope}
                onValueChange={(v) => setScope(v as AdminStatsScope)}
              >
                <SelectTrigger aria-label="Telemetry scope">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="workspace">Active Workspace</SelectItem>
                    <SelectItem value="global">Global Platform (Ops)</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
          ) : null
        }
      >
        {statsQuery.isLoading ? (
          <PageLoadingSkeleton sections={1} label="Loading funnel telemetry" />
        ) : (
          <div className="grid gap-3 sm:grid-cols-5">
            {funnelMetrics.map((metric) => (
              <Card key={metric.label}>
                <CardHeader className="p-4 pb-2">
                  <CardDescription className="text-xs">{metric.label}</CardDescription>
                  <CardTitle className="text-xl">{metric.value}</CardTitle>
                </CardHeader>
                <CardContent className="p-4 pt-0">
                  <span className="text-xs text-muted-foreground">{metric.desc}</span>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </PageSection>

      <PageSection
        title="Per-Source CTR & Governance Scorecard"
        description="Compare source alert volume, weight, delay_minutes, licensing constraints, and click-through rate (CTR%) to tune or retire noisy feeds."
      >
        {statsQuery.isLoading ? (
          <PageLoadingSkeleton sections={1} label="Loading source scorecard" />
        ) : (statsQuery.data?.sourceStats.length ?? 0) === 0 ? (
          <EmptyState
            icon={BarChart3}
            title="No source telemetry yet"
            description="Seed sources to inspect per-source CTR and health metrics."
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Source</TableHead>
                <TableHead>Weight</TableHead>
                <TableHead>Compliance & Health</TableHead>
                <TableHead>Raw</TableHead>
                <TableHead>Confirmed</TableHead>
                <TableHead>Alerts</TableHead>
                <TableHead>Clicks</TableHead>
                <TableHead className="text-right">CTR</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {statsQuery.data!.sourceStats.map((st) => (
                <TableRow key={st.sourceId}>
                  <TableCell>
                    <div className="flex flex-col">
                      <span className="font-medium">{st.sourceName}</span>
                      <span className="text-xs text-muted-foreground">
                        {formatIdentifierLabel(st.category)}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="font-semibold">{st.weight}</TableCell>
                  <TableCell>
                    <SourceComplianceBadges
                      healthStatus={st.healthStatus}
                      delayMinutes={st.delayMinutes}
                      redistributionAllowed={st.redistributionAllowed}
                      attributionRequired={st.attributionRequired}
                    />
                  </TableCell>
                  <TableCell>{st.rawEventsCount}</TableCell>
                  <TableCell>{st.confirmedGroupsCount}</TableCell>
                  <TableCell>{st.alertsDispatchedCount}</TableCell>
                  <TableCell>{st.linkClicksCount}</TableCell>
                  <TableCell className="text-right">
                    <Badge variant={st.ctrPercent > 0 ? 'default' : 'secondary'}>
                      {st.ctrPercent}%
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </PageSection>

      {isOpsAdmin ? (
        <PageSection
          title="Immutable Admin Audit Logs"
          description="Ops Admin view of every mutation to global sources, weights, licensing metadata, topics, channels, members, and service keys."
        >
          {auditQuery.isLoading ? (
            <PageLoadingSkeleton sections={1} label="Loading admin audit logs" />
          ) : (auditQuery.data?.auditLogs.length ?? 0) === 0 ? (
            <EmptyState
              icon={ScrollText}
              title="No admin mutations recorded yet"
              description="Any tuning or provisioning action appends an immutable record here."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Timestamp</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Entity</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {auditQuery.data!.auditLogs.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatUtcTimestamp(log.createdAt)}
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium">
                          {log.actorEmail ?? log.actorUserId.slice(0, 8)}
                        </span>
                        <Badge variant="outline">
                          {formatIdentifierLabel(log.actorRole)}
                        </Badge>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">{formatIdentifierLabel(log.action)}</Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatIdentifierLabel(log.entityType)} · {log.entityId.slice(0, 8)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </PageSection>
      ) : null}
    </div>
  );
}
