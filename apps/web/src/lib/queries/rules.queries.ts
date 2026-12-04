import { queryOptions } from '@tanstack/react-query';
import type {
  AlertRule,
  ChannelDestination,
  CreateAlertRuleInput,
  DispatchStatus,
  RichAlertPayload,
  Severity,
  UpdateAlertRuleInput,
} from '@sonrisa/shared';
import { fetchApiJson } from '@/helpers/api-client';
import { queryKeys } from './query-keys';

export interface HydratedAlertRule extends AlertRule {
  dispatchesCount: number;
}

export interface WorkspaceDispatchSummary {
  id: string;
  ruleId: string;
  ruleName: string;
  dedupGroupId: string;
  eventId: string;
  destinationId: string;
  destinationLabel: string;
  channelType: string;
  severity: Severity;
  status: DispatchStatus;
  attemptCount: number;
  scheduledFor: string;
  sentAt: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  payloadSnapshot: RichAlertPayload;
  createdAt: string;
}

export const rulesQueries = {
  list: () =>
    queryOptions({
      queryKey: queryKeys.rules.list(),
      queryFn: ({ signal }) =>
        fetchApiJson<{ rules: HydratedAlertRule[] }>('/api/v1/rules', { signal }),
    }),

  destinations: () =>
    queryOptions({
      queryKey: queryKeys.rules.destinations(),
      queryFn: ({ signal }) =>
        fetchApiJson<{ destinations: ChannelDestination[] }>('/api/v1/rules/destinations', {
          signal,
        }),
    }),

  dispatches: (limit = 50) =>
    queryOptions({
      queryKey: queryKeys.rules.dispatches(limit),
      queryFn: ({ signal }) =>
        fetchApiJson<{ dispatches: WorkspaceDispatchSummary[] }>(
          `/api/v1/rules/dispatches?limit=${limit}`,
          { signal },
        ),
      staleTime: 15 * 1000,
    }),
};

export const rulesMutations = {
  create: (input: CreateAlertRuleInput) =>
    fetchApiJson<{ rule: HydratedAlertRule }>('/api/v1/rules', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  update: (ruleId: string, input: UpdateAlertRuleInput) =>
    fetchApiJson<{ rule: HydratedAlertRule }>(`/api/v1/rules/${ruleId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),

  remove: (ruleId: string) =>
    fetchApiJson<{ ok: boolean }>(`/api/v1/rules/${ruleId}`, {
      method: 'DELETE',
    }),
};
