import { queryOptions } from '@tanstack/react-query';
import type {
  ConfirmationState,
  EventCategory,
  GeoCoordinates,
  Severity,
} from '@sonrisa/shared';
import { fetchApiJson } from '@/helpers/api-client';
import { queryKeys, type EventGroupsFilterKey } from './query-keys';

export interface CanonicalEventItem {
  id: string;
  dedupGroupId: string;
  sourceId: string;
  externalId: string | null;
  sourceName: string;
  sourceUrl: string;
  title: string;
  summary: string | null;
  occurredAt: string;
  ingestedAt: string;
  category: EventCategory;
  topics: string[];
  entities: string[];
  metrics: Record<string, number>;
  region: string | null;
  geo: GeoCoordinates | null;
  severity: Severity;
  sourceWeight: number;
  confirmationState: ConfirmationState;
}

export interface DedupGroupWithEvents {
  id: string;
  fingerprint: string;
  category: EventCategory;
  canonicalTitle: string;
  severity: Severity;
  confirmationState: ConfirmationState;
  distinctSourceCount: number;
  combinedWeight: number;
  sourceWeights: Record<string, number>;
  latestMetrics: Record<string, number>;
  region: string | null;
  firstSeenAt: string;
  windowExpiresAt: string;
  confirmedAt: string | null;
  updatedAt: string;
  events: CanonicalEventItem[];
}

function buildGroupsQueryString(filters: EventGroupsFilterKey): string {
  const params = new URLSearchParams();
  if (filters.category) params.set('category', filters.category);
  if (filters.confirmationState) params.set('confirmationState', filters.confirmationState);
  if (filters.severity) params.set('severity', filters.severity);
  if (filters.limit) params.set('limit', String(filters.limit));
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export const eventsQueries = {
  groups: (filters: EventGroupsFilterKey = {}) =>
    queryOptions({
      queryKey: queryKeys.events.groups(filters),
      queryFn: ({ signal }) =>
        fetchApiJson<{ groups: DedupGroupWithEvents[] }>(
          `/api/v1/events/groups${buildGroupsQueryString(filters)}`,
          { signal },
        ),
      staleTime: 15 * 1000,
    }),
};
