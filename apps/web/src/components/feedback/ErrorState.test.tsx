import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/render-with-providers';
import { ErrorState } from './ErrorState';

describe('ErrorState', () => {
  it('renders destructive alert message and invokes onRetry callback when clicked', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();

    renderWithProviders(
      <ErrorState
        title="Failed to fetch events"
        message="Database connection timed out."
        retryLabel="Retry fetch"
        onRetry={onRetry}
      />,
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Failed to fetch events')).toBeInTheDocument();
    expect(screen.getByText('Database connection timed out.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Retry fetch' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
