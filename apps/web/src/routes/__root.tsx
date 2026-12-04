import {
  Outlet,
  createRootRouteWithContext,
  useNavigate,
  useRouterState,
} from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { WorkspaceHeaderControls } from '@/components/domain/WorkspaceHeaderControls';
import { AppShell, type AppNavItem } from '@/components/layout/AppShell';
import { Toaster } from '@/components/ui/sonner';
import { authMutations, authQueries } from '@/lib/queries/auth.queries';
import { queryKeys } from '@/lib/queries/query-keys';

export interface RouterContext {
  queryClient: QueryClient;
}

export const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
});

function RootLayout() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { data: session } = useQuery(authQueries.session());

  const switchWorkspaceMutation = useMutation({
    mutationFn: (workspaceId: string) => authMutations.switchWorkspace(workspaceId),
    onSuccess: async (res) => {
      queryClient.setQueryData(queryKeys.auth.session(), res.session);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.rules.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.events.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.admin.all() }),
      ]);
      toast.success(`Switched to ${res.session.activeWorkspace.workspaceName}`);
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Unable to switch workspace');
    },
  });

  const logoutMutation = useMutation({
    mutationFn: () => authMutations.logout(),
    onSuccess: () => {
      queryClient.setQueryData(queryKeys.auth.session(), null);
      queryClient.removeQueries({ queryKey: queryKeys.rules.all() });
      queryClient.removeQueries({ queryKey: queryKeys.admin.all() });
      toast.success('Signed out');
      void navigate({ to: '/login' });
    },
  });

  const isAdmin = Boolean(
    session &&
      (session.user.isOpsAdmin || session.activeWorkspace.role === 'workspace_admin'),
  );

  const navItems: AppNavItem[] = [
    { label: 'Overview', href: '/', isActive: pathname === '/' },
    { label: 'Live Feed', href: '/events', isActive: pathname.startsWith('/events') },
    { label: 'Alert Rules', href: '/rules', isActive: pathname.startsWith('/rules') },
    ...(isAdmin
      ? [{ label: 'Admin Console', href: '/admin', isActive: pathname.startsWith('/admin') }]
      : []),
  ];

  return (
    <>
      <AppShell
        environmentBadge="v1 Minimal Build"
        navItems={navItems}
        onNavigate={(href) => void navigate({ to: href })}
        headerActions={
          <WorkspaceHeaderControls
            session={session}
            isSwitchingWorkspace={switchWorkspaceMutation.isPending}
            isLoggingOut={logoutMutation.isPending}
            onSwitchWorkspace={(wsId) => switchWorkspaceMutation.mutate(wsId)}
            onLogout={() => logoutMutation.mutate()}
            onSignInClick={() => void navigate({ to: '/login' })}
          />
        }
      >
        <Outlet />
      </AppShell>
      <Toaster />
    </>
  );
}
