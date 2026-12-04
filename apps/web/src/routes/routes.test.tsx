import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderAppRoute } from '@/test/render-with-providers';

const MOCK_OPS_SESSION = {
  user: {
    id: '550e8400-e29b-41d4-a716-446655440000',
    email: 'ops@sonrisa.dev',
    name: 'Ops Admin',
    avatarUrl: null,
    isOpsAdmin: true,
  },
  activeWorkspace: {
    workspaceId: '660e8400-e29b-41d4-a716-446655440000',
    workspaceName: 'Sonrisa HQ',
    workspaceSlug: 'sonrisa-hq',
    role: 'workspace_admin' as const,
  },
  memberships: [
    {
      workspaceId: '660e8400-e29b-41d4-a716-446655440000',
      workspaceName: 'Sonrisa HQ',
      workspaceSlug: 'sonrisa-hq',
      role: 'workspace_admin' as const,
    },
  ],
  devBypassEnabled: true,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('@sonrisa/web Dashboard routes', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders Access Denied page with unprovisioned Google email details', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse({ code: 'UNAUTHENTICATED' }, 401),
    );

    renderAppRoute('/access-denied?email=stranger%40example.com');
    expect(
      await screen.findByRole('heading', { name: 'Workspace Access Not Provisioned' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/No workspace membership found for stranger@example.com/),
    ).toBeInTheDocument();
  });

  it('renders Login page with Google OAuth and AUTH_DEV_BYPASS personas when enabled', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v1/auth/config')) {
        return jsonResponse({ googleOAuthConfigured: true, devBypassEnabled: true });
      }
      if (url.includes('/api/v1/auth/dev-personas')) {
        return jsonResponse({
          personas: [
            {
              email: 'ops@sonrisa.dev',
              workspaceRole: 'workspace_admin',
              workspaceName: 'Sonrisa HQ',
              isOpsAdmin: true,
            },
          ],
        });
      }
      return jsonResponse({ code: 'UNAUTHENTICATED' }, 401);
    });

    renderAppRoute('/login');
    expect(await screen.findByRole('heading', { name: 'Sign In' })).toBeInTheDocument();
    expect(await screen.findByText('ops@sonrisa.dev')).toBeInTheDocument();
  });

  it('renders Alert Rules and queued dispatches with tracked click links for authenticated users', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v1/auth/me')) {
        return jsonResponse({ session: MOCK_OPS_SESSION });
      }
      if (url.includes('/api/v1/rules/destinations')) {
        return jsonResponse({
          destinations: [
            {
              id: '770e8400-e29b-41d4-a716-446655440000',
              workspaceId: MOCK_OPS_SESSION.activeWorkspace.workspaceId,
              channelType: 'email',
              label: 'Ops Email',
              enabled: true,
              config: { emailAddress: 'ops@sonrisa.dev' },
              failureReason: null,
              verifiedAt: null,
              createdAt: '2026-12-04T12:00:00Z',
              updatedAt: '2026-12-04T12:00:00Z',
            },
          ],
        });
      }
      if (url.includes('/api/v1/rules/dispatches')) {
        return jsonResponse({
          dispatches: [
            {
              id: '880e8400-e29b-41d4-a716-446655440000',
              ruleId: '990e8400-e29b-41d4-a716-446655440000',
              ruleName: 'Major Earthquakes',
              dedupGroupId: 'aa0e8400-e29b-41d4-a716-446655440000',
              eventId: 'bb0e8400-e29b-41d4-a716-446655440000',
              destinationId: '770e8400-e29b-41d4-a716-446655440000',
              destinationLabel: 'Ops Email',
              channelType: 'email',
              severity: 'critical',
              status: 'queued',
              attemptCount: 0,
              scheduledFor: '2026-12-04T12:00:00Z',
              sentAt: null,
              errorCode: null,
              errorMessage: null,
              createdAt: '2026-12-04T12:00:00Z',
              payloadSnapshot: {
                alertId: '880e8400-e29b-41d4-a716-446655440000',
                dedupGroupId: 'aa0e8400-e29b-41d4-a716-446655440000',
                eventId: 'bb0e8400-e29b-41d4-a716-446655440000',
                ruleId: '990e8400-e29b-41d4-a716-446655440000',
                ruleName: 'Major Earthquakes',
                workspaceId: MOCK_OPS_SESSION.activeWorkspace.workspaceId,
                headline: 'M 7.1 Offshore Honshu Earthquake',
                summary: null,
                category: 'natural_disaster',
                severity: 'critical',
                confirmationState: 'confirmed',
                distinctSourceCount: 1,
                combinedWeight: 9,
                topics: ['earthquake'],
                entities: ['earthquake'],
                metrics: { magnitude: 7.1 },
                region: 'Japan',
                occurredAt: '2026-12-04T12:00:00Z',
                dispatchedAt: '2026-12-04T12:00:00Z',
                sources: [
                  {
                    sourceId: 'cc0e8400-e29b-41d4-a716-446655440000',
                    sourceName: 'USGS Earthquakes',
                    trackedUrl: 'http://localhost:4000/api/v1/alerts/clicks/tok123',
                    canonicalUrl: 'https://earthquake.usgs.gov/event/1',
                    attributionRequired: true,
                    attributionText: 'Credit: USGS',
                    delayMinutes: 0,
                  },
                ],
                attributionLines: ['Credit: USGS'],
                maxDelayMinutes: 0,
              },
            },
          ],
        });
      }
      return jsonResponse({
        rules: [
          {
            id: '990e8400-e29b-41d4-a716-446655440000',
            workspaceId: MOCK_OPS_SESSION.activeWorkspace.workspaceId,
            createdByUserId: MOCK_OPS_SESSION.user.id,
            name: 'Major Earthquakes',
            enabled: true,
            category: 'natural_disaster',
            keywordOrTopic: 'earthquake',
            entity: null,
            region: null,
            threshold: { metric: 'magnitude', operator: 'gte', value: 5.5 },
            cadence: 'realtime',
            latencyOverrideSeconds: null,
            destinationIds: ['770e8400-e29b-41d4-a716-446655440000'],
            ruleOperatorsExt: {},
            createdAt: '2026-12-04T12:00:00Z',
            updatedAt: '2026-12-04T12:00:00Z',
            dispatchesCount: 1,
          },
        ],
      });
    });

    renderAppRoute('/rules');
    expect(await screen.findByRole('heading', { name: 'Alert Rules' })).toBeInTheDocument();
    expect(await screen.findByText('M 7.1 Offshore Honshu Earthquake')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /USGS Earthquakes/i })).toHaveAttribute(
      'href',
      'http://localhost:4000/api/v1/alerts/clicks/tok123',
    );
  });

  it('renders Dual-Role Admin Console tabs and licensing guardrails for Ops Admin', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v1/auth/me')) {
        return jsonResponse({ session: MOCK_OPS_SESSION });
      }
      if (url.includes('/api/v1/admin/sources')) {
        return jsonResponse({
          sources: [
            {
              id: 'cc0e8400-e29b-41d4-a716-446655440000',
              slug: 'cnbc-markets-rss',
              name: 'CNBC Markets RSS',
              category: 'market_movement',
              adapterType: 'rss_atom',
              endpointUrl: 'https://cnbc.com/rss',
              pollIntervalSeconds: 180,
              enabled: true,
              weight: 4,
              defaultSeverity: 'standard',
              healthStatus: 'healthy',
              consecutiveFailures: 0,
              lastPolledAt: null,
              lastSuccessAt: null,
              backoffUntil: null,
              adapterConfig: {},
              licenseType: 'Publisher RSS (Link-Back Only)',
              attributionRequired: true,
              attributionText: 'Headline via CNBC',
              delayMinutes: 15,
              redistributionAllowed: false,
              termsUrl: null,
              createdAt: '2026-12-04T12:00:00Z',
              updatedAt: '2026-12-04T12:00:00Z',
              workspaceEnabled: true,
              workspaceConfigOverrides: {},
            },
          ],
        });
      }
      return jsonResponse({});
    });

    renderAppRoute('/admin');
    expect(await screen.findByRole('heading', { name: 'Admin Console' })).toBeInTheDocument();
    expect(await screen.findByText('CNBC Markets RSS')).toBeInTheDocument();
    expect(screen.getByText('Delayed 15m')).toBeInTheDocument();
    expect(screen.getByText('No Redistribution')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Channels & Service Keys' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Stats & Audit' })).toBeInTheDocument();
  });
});
