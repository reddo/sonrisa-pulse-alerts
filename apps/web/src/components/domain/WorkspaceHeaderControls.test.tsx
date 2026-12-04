import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/render-with-providers';
import { WorkspaceHeaderControls } from './WorkspaceHeaderControls';

describe('WorkspaceHeaderControls', () => {
  it('renders Sign In button when unauthenticated', async () => {
    const onSignIn = vi.fn();
    const user = userEvent.setup();

    renderWithProviders(
      <WorkspaceHeaderControls
        session={null}
        onSwitchWorkspace={vi.fn()}
        onLogout={vi.fn()}
        onSignInClick={onSignIn}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(onSignIn).toHaveBeenCalledOnce();
  });

  it('displays effective Ops Admin role badge and active workspace name when signed in', () => {
    renderWithProviders(
      <WorkspaceHeaderControls
        session={{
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
            role: 'workspace_admin',
          },
          memberships: [
            {
              workspaceId: '660e8400-e29b-41d4-a716-446655440000',
              workspaceName: 'Sonrisa HQ',
              workspaceSlug: 'sonrisa-hq',
              role: 'workspace_admin',
            },
          ],
          devBypassEnabled: true,
        }}
        onSwitchWorkspace={vi.fn()}
        onLogout={vi.fn()}
        onSignInClick={vi.fn()}
      />,
    );

    expect(screen.getByText('Ops Admin')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sonrisa HQ/i })).toBeInTheDocument();
  });
});
