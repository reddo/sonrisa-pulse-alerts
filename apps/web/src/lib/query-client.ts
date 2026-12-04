import { QueryClient } from '@tanstack/react-query';

export interface CreateAppQueryClientOptions {
  retry?: boolean | number;
  staleTimeMs?: number;
  gcTimeMs?: number;
}

/**
 * Factory creating a configured `QueryClient` per TanStack Query & Integration best practices.
 * Coordinates `staleTime` (1 min) and `gcTime` (10 min) as the single authoritative client cache.
 */
export function createAppQueryClient(options?: CreateAppQueryClientOptions): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: options?.staleTimeMs ?? 60 * 1000,
        gcTime: options?.gcTimeMs ?? 10 * 60 * 1000,
        retry: options?.retry ?? 1,
        refetchOnWindowFocus: false,
      },
      mutations: {
        retry: false,
      },
    },
  });
}
