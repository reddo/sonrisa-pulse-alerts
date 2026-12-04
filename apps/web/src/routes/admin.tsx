import { createRoute, useNavigate } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { ShieldAlert } from 'lucide-react';
import { AuthRequiredPrompt } from '@/components/domain/AuthRequiredPrompt';
import { EmptyState } from '@/components/feedback/EmptyState';
import { PageLoadingSkeleton } from '@/components/feedback/PageLoadingSkeleton';
import { PageLayout } from '@/components/layout/PageLayout';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ChannelsAndKeysAdminTab } from '@/features/admin/ChannelsAndKeysAdminTab';
import { MembersAdminTab } from '@/features/admin/MembersAdminTab';
import { SourcesAdminTab } from '@/features/admin/SourcesAdminTab';
import { StatsAndAuditAdminTab } from '@/features/admin/StatsAndAuditAdminTab';
import { TopicsAdminTab } from '@/features/admin/TopicsAdminTab';
import { authQueries } from '@/lib/queries/auth.queries';
import { rootRoute } from './__root';

export const adminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin',
  pendingComponent: () => <PageLoadingSkeleton sections={2} label="Loading admin console" />,
  component: AdminPage,
});

export function AdminPage() {
  const navigate = useNavigate();
  const { data: session, isLoading: isSessionLoading } = useQuery(authQueries.session());

  if (isSessionLoading) {
    return <PageLoadingSkeleton sections={2} label="Checking admin session" />;
  }

  if (!session) {
    return (
      <AuthRequiredPrompt
        pageTitle="Admin Console"
        pageDescription="Manage data sources, licensing compliance, topics, notification channels, scoped service tokens, and CTR telemetry."
        onSignIn={() => void navigate({ to: '/login' })}
      />
    );
  }

  const isOpsAdmin = session.user.isOpsAdmin;
  const isWorkspaceAdmin = isOpsAdmin || session.activeWorkspace.role === 'workspace_admin';

  if (!isWorkspaceAdmin) {
    return (
      <PageLayout
        title="Admin Console"
        badge="Restricted"
        description="Workspace Admin or Platform Ops Admin permissions are required to access governance settings."
      >
        <EmptyState
          icon={ShieldAlert}
          title="Admin privileges required"
          description="Your current role in this workspace is Member. Ask a Workspace Admin to upgrade your role if you need to manage workspace sources or notification channels."
        />
      </PageLayout>
    );
  }

  return (
    <PageLayout
      title="Admin Console"
      badge={isOpsAdmin ? 'Ops Admin + Workspace Admin' : 'Workspace Admin'}
      description="Dual-role governance across data sources & licensing metadata, canonical topics, decoupled channel destinations & scoped service keys, pre-provisioned members, and CTR telemetry."
    >
      <Tabs defaultValue="sources">
        <TabsList>
          <TabsTrigger value="sources">Sources & Licensing</TabsTrigger>
          <TabsTrigger value="topics">Topics</TabsTrigger>
          <TabsTrigger value="channels">Channels & Service Keys</TabsTrigger>
          <TabsTrigger value="members">Workspace Members</TabsTrigger>
          <TabsTrigger value="stats">Stats & Audit</TabsTrigger>
        </TabsList>

        <TabsContent value="sources">
          <SourcesAdminTab isOpsAdmin={isOpsAdmin} />
        </TabsContent>

        <TabsContent value="topics">
          <TopicsAdminTab isOpsAdmin={isOpsAdmin} />
        </TabsContent>

        <TabsContent value="channels">
          <ChannelsAndKeysAdminTab
            isOpsAdmin={isOpsAdmin}
            activeWorkspaceId={session.activeWorkspace.workspaceId}
          />
        </TabsContent>

        <TabsContent value="members">
          <MembersAdminTab />
        </TabsContent>

        <TabsContent value="stats">
          <StatsAndAuditAdminTab isOpsAdmin={isOpsAdmin} />
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}
