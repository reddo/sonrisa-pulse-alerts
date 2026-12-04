import { queryOptions } from '@tanstack/react-query';
import type { EventCategory } from '@sonrisa/shared';
import { fetchApiJson } from '@/helpers/api-client';
import { queryKeys } from './query-keys';

export interface ApiHealthResponse {
  status: string;
  ready: boolean;
  service: string;
  environment: string;
  supportedCategories: EventCategory[];
  timestamp: string;
}

export const healthQueries = {
  status: () =>
    queryOptions({
      queryKey: queryKeys.health.status(),
      queryFn: ({ signal }) => fetchApiJson<ApiHealthResponse>('/api/v1/health', { signal }),
      staleTime: 30 * 1000,
    }),
};
