import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { Button } from '@/components/ui/button';
import { renderAppRoute, renderWithProviders } from '@/test/render-with-providers';
import { AppShell } from './AppShell';

describe('AppShell', () => {
  it('renders brand header, optional badge, navigation items, actions, and main content', () => {
    renderWithProviders(
      <AppShell
        brandTitle="Sonrisa Ops"
        environmentBadge="Staging"
        navItems={[
          { label: 'Live Feed', href: '/feed', isActive: true },
          { label: 'Alert Rules', href: '/rules' },
        ]}
        headerActions={<Button size="sm">Sign Out</Button>}
      >
        <p>Main dashboard body</p>
      </AppShell>,
    );

    expect(screen.getByText('Sonrisa Ops')).toBeInTheDocument();
    expect(screen.getByText('Staging')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Live Feed' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Alert Rules' })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('button', { name: 'Sign Out' })).toBeInTheDocument();
    expect(screen.getByText('Main dashboard body')).toBeInTheDocument();
  });

  it('mounts cleanly inside the TanStack Router root route', async () => {
    renderAppRoute('/');
    expect(await screen.findByRole('heading', { name: 'Platform Overview' })).toBeInTheDocument();
    expect(screen.getByText('Breaking News')).toBeInTheDocument();
    expect(screen.getByText('Natural Disaster')).toBeInTheDocument();
  });
});
