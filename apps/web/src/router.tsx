import { createRouter, type RouterHistory } from '@tanstack/react-router';
import type { QueryClient } from '@tanstack/react-query';
import { rootRoute } from './routes/__root';
import { indexRoute } from './routes/index';

export const routeTree = rootRoute.addChildren([indexRoute]);

export interface CreateAppRouterOptions {
  queryClient: QueryClient;
  history?: RouterHistory;
}

/**
 * Builds a typed TanStack Router instance passing `queryClient` through context
 * and setting `defaultPreloadStaleTime: 0` so TanStack Query acts as the single cache source.
 */
export function createAppRouter({ queryClient, history }: CreateAppRouterOptions) {
  return createRouter({
    routeTree,
    context: { queryClient },
    history,
    defaultPreload: 'intent',
    defaultPreloadStaleTime: 0,
    scrollRestoration: true,
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
