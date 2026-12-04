import { createRouter, type RouterHistory } from '@tanstack/react-router';
import type { QueryClient } from '@tanstack/react-query';
import { rootRoute } from './routes/__root';
import { accessDeniedRoute } from './routes/access-denied';
import { adminRoute } from './routes/admin';
import { eventsRoute } from './routes/events';
import { indexRoute } from './routes/index';
import { loginRoute } from './routes/login';
import { rulesRoute } from './routes/rules';

export const routeTree = rootRoute.addChildren([
  indexRoute,
  loginRoute,
  accessDeniedRoute,
  eventsRoute,
  rulesRoute,
  adminRoute,
]);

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
