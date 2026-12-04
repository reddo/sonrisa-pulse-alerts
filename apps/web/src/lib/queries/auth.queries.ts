import { queryOptions } from '@tanstack/react-query';
import type { AuthenticatedUserSession, WorkspaceRole } from '@sonrisa/shared';
import { ApiClientError, fetchApiJson } from '@/helpers/api-client';
import { queryKeys } from './query-keys';

export interface AuthConfigResponse {
  googleOAuthConfigured: boolean;
  devBypassEnabled: boolean;
}

export interface DevPersonaItem {
  email: string;
  workspaceRole: WorkspaceRole;
  workspaceName: string;
  isOpsAdmin: boolean;
}

export const authQueries = {
  config: () =>
    queryOptions({
      queryKey: queryKeys.auth.config(),
      queryFn: ({ signal }) => fetchApiJson<AuthConfigResponse>('/api/v1/auth/config', { signal }),
      staleTime: 5 * 60 * 1000,
    }),

  session: () =>
    queryOptions({
      queryKey: queryKeys.auth.session(),
      queryFn: async ({ signal }): Promise<AuthenticatedUserSession | null> => {
        try {
          const res = await fetchApiJson<{ session: AuthenticatedUserSession }>(
            '/api/v1/auth/me',
            { signal },
          );
          return res.session;
        } catch (err) {
          if (err instanceof ApiClientError && err.statusCode === 401) {
            return null;
          }
          throw err;
        }
      },
      staleTime: 60 * 1000,
      retry: false,
    }),

  devPersonas: () =>
    queryOptions({
      queryKey: queryKeys.auth.devPersonas(),
      queryFn: ({ signal }) =>
        fetchApiJson<{ personas: DevPersonaItem[] }>('/api/v1/auth/dev-personas', { signal }),
      staleTime: 60 * 1000,
    }),
};

export const authMutations = {
  devLogin: (email: string) =>
    fetchApiJson<{ session: AuthenticatedUserSession }>('/api/v1/auth/dev-login', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  switchWorkspace: (workspaceId: string) =>
    fetchApiJson<{ session: AuthenticatedUserSession }>('/api/v1/auth/switch-workspace', {
      method: 'POST',
      body: JSON.stringify({ workspaceId }),
    }),

  logout: () =>
    fetchApiJson<{ ok: boolean }>('/api/v1/auth/logout', {
      method: 'POST',
    }),
};
