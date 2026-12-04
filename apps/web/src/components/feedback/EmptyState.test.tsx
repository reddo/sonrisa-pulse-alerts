import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { Inbox } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { renderWithProviders } from '@/test/render-with-providers';
import { EmptyState } from './EmptyState';

describe('EmptyState', () => {
  it('renders icon component, title, description, and optional call-to-action', () => {
    renderWithProviders(
      <EmptyState
        icon={Inbox}
        title="No matching alert rules"
        description="Create your first alert rule to receive confirmed notifications."
        action={<Button>Create Rule</Button>}
      />,
    );

    expect(screen.getByText('No matching alert rules')).toBeInTheDocument();
    expect(
      screen.getByText('Create your first alert rule to receive confirmed notifications.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create Rule' })).toBeInTheDocument();
  });
});
