import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { Button } from '@/components/ui/button';
import { renderWithProviders } from '@/test/render-with-providers';
import { PageSection } from './PageSection';

describe('PageSection', () => {
  it('renders card section header, description, header actions, body, and footer', () => {
    renderWithProviders(
      <PageSection
        title="Notification Channels"
        description="Active workspace Email and Slack destinations."
        actions={<Button size="sm">Add Destination</Button>}
        footer={<span>2 verified destinations</span>}
      >
        <p>Destination rows</p>
      </PageSection>,
    );

    expect(screen.getByText('Notification Channels')).toBeInTheDocument();
    expect(screen.getByText('Active workspace Email and Slack destinations.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add Destination' })).toBeInTheDocument();
    expect(screen.getByText('Destination rows')).toBeInTheDocument();
    expect(screen.getByText('2 verified destinations')).toBeInTheDocument();
  });
});
