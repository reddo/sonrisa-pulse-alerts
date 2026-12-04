import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { Button } from '@/components/ui/button';
import { renderWithProviders } from '@/test/render-with-providers';
import { PageLayout } from './PageLayout';

describe('PageLayout', () => {
  it('renders page h1 title, description, badge, action slot, and child sections', () => {
    renderWithProviders(
      <PageLayout
        title="Alert Rules"
        badge="Workspace"
        description="Configure flat filter rules across categories and thresholds."
        actions={<Button>New Rule</Button>}
      >
        <div>Rules table content</div>
      </PageLayout>,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Alert Rules' })).toBeInTheDocument();
    expect(screen.getByText('Workspace')).toBeInTheDocument();
    expect(
      screen.getByText('Configure flat filter rules across categories and thresholds.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New Rule' })).toBeInTheDocument();
    expect(screen.getByText('Rules table content')).toBeInTheDocument();
  });
});
