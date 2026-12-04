import { createRoute, useNavigate } from '@tanstack/react-router';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { z } from 'zod';
import { PageLayout } from '@/components/layout/PageLayout';
import { PageSection } from '@/components/layout/PageSection';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { rootRoute } from './__root';

const AccessDeniedSearchSchema = z.object({
  email: z.string().optional(),
});

export const accessDeniedRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/access-denied',
  validateSearch: (search) => {
    const parsed = AccessDeniedSearchSchema.safeParse(search);
    return parsed.success ? parsed.data : {};
  },
  component: AccessDeniedPage,
});

export function AccessDeniedPage() {
  const navigate = useNavigate();
  const { email } = accessDeniedRoute.useSearch();

  return (
    <PageLayout
      title="Workspace Access Not Provisioned"
      badge="403 Restricted"
      description="Your Google identity was verified, but your email has not been added to any Sonrisa Pulse Alerts workspace."
    >
      <PageSection
        title="Pre-Provisioned Membership Required"
        description="Self-service sign-ups and open invite links are disabled in v1."
        footer={
          <Button variant="outline" onClick={() => void navigate({ to: '/login' })}>
            <ArrowLeft data-icon="inline-start" />
            Back to Sign In
          </Button>
        }
      >
        <Alert variant="destructive">
          <ShieldAlert aria-hidden="true" />
          <AlertTitle>
            {email ? `No workspace membership found for ${email}` : 'No workspace membership found'}
          </AlertTitle>
          <AlertDescription>
            Ask a Workspace Admin or Internal Ops Admin to add your Google account email under{' '}
            <strong>Admin Console → Workspace Members</strong>, then sign in again.
          </AlertDescription>
        </Alert>
      </PageSection>
    </PageLayout>
  );
}
