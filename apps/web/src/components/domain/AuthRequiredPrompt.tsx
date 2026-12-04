import { Lock, LogIn } from 'lucide-react';
import { EmptyState } from '@/components/feedback/EmptyState';
import { PageLayout } from '@/components/layout/PageLayout';
import { Button } from '@/components/ui/button';

export interface AuthRequiredPromptProps {
  pageTitle: string;
  pageDescription: string;
  onSignIn: () => void;
}

/**
 * Standardized unauthenticated guard state rendered inside protected routes
 * (`/rules`, `/events`, `/admin`) while keeping the canonical `PageLayout` frame.
 */
export function AuthRequiredPrompt({
  pageTitle,
  pageDescription,
  onSignIn,
}: AuthRequiredPromptProps) {
  return (
    <PageLayout title={pageTitle} description={pageDescription} badge="Sign-In Required">
      <EmptyState
        icon={Lock}
        title="Sign in to view this workspace page"
        description="Authenticate with your pre-provisioned Google account to manage alert rules, inspect live event feeds, or administer workspace settings."
        action={
          <Button onClick={onSignIn}>
            <LogIn data-icon="inline-start" />
            Go to Sign In
          </Button>
        }
      />
    </PageLayout>
  );
}
