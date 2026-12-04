import { queryOptions } from '@tanstack/react-query';
import type {
  AdminAuditLogEntry,
  AdminStatsScope,
  ChannelDestination,
  CreateServiceApiKeyInput,
  CreateSourceInput,
  EventCategory,
  PipelineFunnelStats,
  PreProvisionMemberInput,
  RichAlertPayload,
  Severity,
  Source,
  SourceGovernanceStats,
  Topic,
  UpdateSourceInput,
  WorkspaceRole,
} from '@sonrisa/shared';
import { fetchApiJson } from '@/helpers/api-client';
import type { CanonicalEventItem, DedupGroupWithEvents } from './events.queries';
import { queryKeys } from './query-keys';

export interface AdminSourceItem extends Source {
  workspaceEnabled: boolean;
  workspaceConfigOverrides: Record<string, unknown>;
}

export interface WorkspaceMemberRecord {
  id: string;
  workspaceId: string;
  email: string;
  role: WorkspaceRole;
  userId: string | null;
  userName: string | null;
  lastLoginAt: string | null;
  isOpsAdmin: boolean | null;
  createdAt: string;
}

export interface ServiceApiKeyRecord {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  workspaceId: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface OutboxDispatchRecord {
  id: string;
  channelType: string;
  severity: Severity;
  status: string;
  sentAt: string | null;
  devPreview: Record<string, unknown> | null;
  payloadSnapshot: RichAlertPayload;
}

export interface InjectTestEventPayload {
  sourceId: string;
  sourceUrl?: string;
  title: string;
  summary?: string;
  category?: EventCategory;
  topics?: string[];
  entities?: string[];
  metrics?: Record<string, number>;
  region?: string | null;
  severity?: Severity;
  fingerprintOverride?: string;
}

export interface InjectTestEventResponse {
  canonicalEvent: CanonicalEventItem;
  dedupGroup: Omit<DedupGroupWithEvents, 'events'>;
  newlyConfirmed: boolean;
  dispatchesCreated: Array<{ id: string; channelType: string; status: string }>;
}

export const adminQueries = {
  sources: () =>
    queryOptions({
      queryKey: queryKeys.admin.sources(),
      queryFn: ({ signal }) =>
        fetchApiJson<{ sources: AdminSourceItem[] }>('/api/v1/admin/sources', { signal }),
    }),

  topics: () =>
    queryOptions({
      queryKey: queryKeys.admin.topics(),
      queryFn: ({ signal }) => fetchApiJson<{ topics: Topic[] }>('/api/v1/admin/topics', { signal }),
    }),

  channels: () =>
    queryOptions({
      queryKey: queryKeys.admin.channels(),
      queryFn: ({ signal }) =>
        fetchApiJson<{ channels: ChannelDestination[] }>('/api/v1/admin/channels', { signal }),
    }),

  members: () =>
    queryOptions({
      queryKey: queryKeys.admin.members(),
      queryFn: ({ signal }) =>
        fetchApiJson<{ members: WorkspaceMemberRecord[] }>('/api/v1/admin/members', { signal }),
    }),

  serviceKeys: () =>
    queryOptions({
      queryKey: queryKeys.admin.serviceKeys(),
      queryFn: ({ signal }) =>
        fetchApiJson<{ serviceKeys: ServiceApiKeyRecord[] }>('/api/v1/admin/service-keys', {
          signal,
        }),
    }),

  outbox: () =>
    queryOptions({
      queryKey: queryKeys.admin.outbox(),
      queryFn: ({ signal }) =>
        fetchApiJson<{ outbox: OutboxDispatchRecord[] }>('/api/v1/admin/outbox', { signal }),
      staleTime: 10 * 1000,
    }),

  stats: (scope: AdminStatsScope = 'workspace') =>
    queryOptions({
      queryKey: queryKeys.admin.stats(scope),
      queryFn: ({ signal }) =>
        fetchApiJson<{ funnel: PipelineFunnelStats; sourceStats: SourceGovernanceStats[] }>(
          `/api/v1/admin/stats?scope=${scope}`,
          { signal },
        ),
      staleTime: 15 * 1000,
    }),

  auditLogs: (limit = 100) =>
    queryOptions({
      queryKey: queryKeys.admin.auditLogs(limit),
      queryFn: ({ signal }) =>
        fetchApiJson<{ auditLogs: AdminAuditLogEntry[] }>(
          `/api/v1/admin/audit-logs?limit=${limit}`,
          { signal },
        ),
      staleTime: 15 * 1000,
    }),
};

export const adminMutations = {
  createSource: (input: CreateSourceInput) =>
    fetchApiJson<{ source: Source }>('/api/v1/admin/sources', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  updateSource: (sourceId: string, input: UpdateSourceInput) =>
    fetchApiJson<{ source: Source }>(`/api/v1/admin/sources/${sourceId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),

  setWorkspaceSourceEnabled: (sourceId: string, enabled: boolean) =>
    fetchApiJson<{ workspaceSourceConfig: { id: string; enabled: boolean } }>(
      `/api/v1/admin/sources/${sourceId}/workspace-config`,
      {
        method: 'PUT',
        body: JSON.stringify({ enabled }),
      },
    ),

  createTopic: (input: {
    slug: string;
    label: string;
    category: EventCategory;
    keywords: string[];
    scope: 'global' | 'workspace';
  }) =>
    fetchApiJson<{ topic: Topic }>('/api/v1/admin/topics', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  deleteTopic: (topicId: string) =>
    fetchApiJson<{ ok: boolean }>(`/api/v1/admin/topics/${topicId}`, {
      method: 'DELETE',
    }),

  createChannel: (input: {
    channelType: string;
    label: string;
    enabled?: boolean;
    config: Record<string, unknown>;
  }) =>
    fetchApiJson<{ channel: ChannelDestination }>('/api/v1/admin/channels', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  updateChannel: (
    channelId: string,
    input: {
      label?: string;
      enabled?: boolean;
      config?: Record<string, unknown>;
      clearFailure?: boolean;
    },
  ) =>
    fetchApiJson<{ channel: ChannelDestination }>(`/api/v1/admin/channels/${channelId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),

  deleteChannel: (channelId: string) =>
    fetchApiJson<{ ok: boolean }>(`/api/v1/admin/channels/${channelId}`, {
      method: 'DELETE',
    }),

  preProvisionMember: (input: PreProvisionMemberInput) =>
    fetchApiJson<{ member: WorkspaceMemberRecord }>('/api/v1/admin/members', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  updateMemberRole: (memberId: string, role: WorkspaceRole) =>
    fetchApiJson<{ member: WorkspaceMemberRecord }>(`/api/v1/admin/members/${memberId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),

  removeMember: (memberId: string) =>
    fetchApiJson<{ ok: boolean }>(`/api/v1/admin/members/${memberId}`, {
      method: 'DELETE',
    }),

  createServiceKey: (input: CreateServiceApiKeyInput) =>
    fetchApiJson<{ serviceKey: ServiceApiKeyRecord; rawKey: string }>(
      '/api/v1/admin/service-keys',
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    ),

  revokeServiceKey: (keyId: string) =>
    fetchApiJson<{ serviceKey: ServiceApiKeyRecord }>(
      `/api/v1/admin/service-keys/${keyId}/revoke`,
      {
        method: 'POST',
      },
    ),

  injectTestEvent: (input: InjectTestEventPayload) =>
    fetchApiJson<InjectTestEventResponse>('/api/v1/admin/test-events', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
};
