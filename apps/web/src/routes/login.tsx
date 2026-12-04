import { useState, type FormEvent } from 'react';
import { createRoute, useNavigate } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, ShieldCheck, UserCheck } from 'lucide-react';
import { toast } from 'sonner';
import { NormalizedEmailSchema } from '@sonrisa/shared';
import { PageLoadingSkeleton } from '@/components/feedback/PageLoadingSkeleton';
import { PageLayout } from '@/components/layout/PageLayout';
import { PageSection } from '@/components/layout/PageSection';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { ApiClientError } from '@/helpers/api-client';
import { formatIdentifierLabel } from '@/helpers/format-label';
import { authMutations, authQueries } from '@/lib/queries/auth.queries';
import { queryKeys } from '@/lib/queries/query-keys';
import { rootRoute } from './__root';

export const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  pendingComponent: () => <PageLoadingSkeleton sections={2} label="Loading sign-in options" />,
  component: LoginPage,
});

export function LoginPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: config } = useQuery(authQueries.config());
  const { data: session } = useQuery(authQueries.session());

  const devBypassEnabled = Boolean(config?.devBypassEnabled);
  const { data: personasData } = useQuery({
    ...authQueries.devPersonas(),
    enabled: devBypassEnabled,
  });

  const [devEmail, setDevEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);

  const devLoginMutation = useMutation({
    mutationFn: (email: string) => authMutations.devLogin(email),
    onSuccess: async (res) => {
      queryClient.setQueryData(queryKeys.auth.session(), res.session);
      await queryClient.invalidateQueries({ queryKey: queryKeys.rules.all() });
      await queryClient.invalidateQueries({ queryKey: queryKeys.events.all() });
      await queryClient.invalidateQueries({ queryKey: queryKeys.admin.all() });
      toast.success(`Signed in as ${res.session.user.email}`);
      void navigate({ to: '/rules' });
    },
    onError: (err: unknown, attemptedEmail) => {
      if (err instanceof ApiClientError && err.code === 'ACCESS_NOT_PROVISIONED') {
        void navigate({
          to: '/access-denied',
          search: { email: attemptedEmail },
        });
        return;
      }
      toast.error(err instanceof Error ? err.message : 'Unable to sign in');
    },
  });

  function handleDevSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = NormalizedEmailSchema.safeParse(devEmail);
    if (!parsed.success) {
      setEmailError('Enter a valid pre-provisioned email address.');
      return;
    }
    setEmailError(null);
    devLoginMutation.mutate(parsed.data);
  }

  return (
    <PageLayout
      title="Sign In"
      badge="Google OAuth + Pre-Provisioned Access"
      description="Authenticate with Google OAuth. Access and permissions come strictly from pre-provisioned workspace_members entries."
    >
      {session ? (
        <Alert>
          <ShieldCheck aria-hidden="true" />
          <AlertTitle>Already signed in as {session.user.email}</AlertTitle>
          <AlertDescription>
            Active workspace: {session.activeWorkspace.workspaceName} (
            {formatIdentifierLabel(
              session.user.isOpsAdmin ? 'ops_admin' : session.activeWorkspace.role,
            )}
            ).
          </AlertDescription>
        </Alert>
      ) : null}

      <PageSection
        title="Continue with Google"
        description="Verifies your Google account identity on the Express backend and binds a session to your active workspace."
      >
        {config && !config.googleOAuthConfigured ? (
          <Alert>
            <KeyRound aria-hidden="true" />
            <AlertTitle>Google OAuth credentials not configured yet</AlertTitle>
            <AlertDescription>
              Set <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code> in{' '}
              <code>.env</code> for live Google sign-in, or enable{' '}
              <code>AUTH_DEV_BYPASS=true</code> during local development.
            </AlertDescription>
          </Alert>
        ) : null}

        <div className="flex items-center gap-3">
          <Button asChild disabled={config !== undefined && !config.googleOAuthConfigured}>
            <a href="/api/v1/auth/google">
              <ShieldCheck data-icon="inline-start" />
              Continue with Google
            </a>
          </Button>
        </div>
      </PageSection>

      {devBypassEnabled ? (
        <PageSection
          title="Local Development Quick Sign-In"
          description="AUTH_DEV_BYPASS is enabled in this non-production environment. Sign in as any pre-provisioned workspace_members account (hard-blocked in production)."
        >
          {personasData && personasData.personas.length > 0 ? (
            <div className="flex flex-col gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                Seeded Workspace Personas
              </p>
              <div className="flex flex-wrap gap-2">
                {personasData.personas.map((persona) => (
                  <Button
                    key={`${persona.workspaceName}:${persona.email}`}
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={devLoginMutation.isPending}
                    onClick={() => devLoginMutation.mutate(persona.email)}
                  >
                    {devLoginMutation.isPending ? (
                      <Spinner data-icon="inline-start" />
                    ) : (
                      <UserCheck data-icon="inline-start" />
                    )}
                    {persona.email}
                    <Badge variant="secondary">
                      {formatIdentifierLabel(
                        persona.isOpsAdmin ? 'ops_admin' : persona.workspaceRole,
                      )}
                    </Badge>
                  </Button>
                ))}
              </div>
            </div>
          ) : null}

          <form onSubmit={handleDevSubmit} className="max-w-md">
            <FieldGroup>
              <Field data-invalid={emailError ? true : undefined}>
                <FieldLabel htmlFor="dev-login-email">Pre-Provisioned Email</FieldLabel>
                <Input
                  id="dev-login-email"
                  type="email"
                  placeholder="ops@sonrisa.dev"
                  value={devEmail}
                  onChange={(e) => {
                    setDevEmail(e.target.value);
                    if (emailError) setEmailError(null);
                  }}
                  aria-invalid={emailError ? true : undefined}
                />
                <FieldDescription>
                  {emailError ??
                    'Unlisted emails will still be rejected with 403 ACCESS_NOT_PROVISIONED.'}
                </FieldDescription>
              </Field>

              <div>
                <Button type="submit" variant="secondary" disabled={devLoginMutation.isPending}>
                  {devLoginMutation.isPending ? <Spinner data-icon="inline-start" /> : null}
                  Sign In with Dev Session
                </Button>
              </div>
            </FieldGroup>
          </form>
        </PageSection>
      ) : null}
    </PageLayout>
  );
}
