import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/render-with-providers';
import { PageLoadingSkeleton } from './PageLoadingSkeleton';

describe('PageLoadingSkeleton', () => {
  it('renders accessible busy status container with requested skeleton sections', () => {
    renderWithProviders(<PageLoadingSkeleton sections={3} label="Loading live event feed" />);

    const status = screen.getByRole('status', { name: 'Loading live event feed' });
    expect(status).toHaveAttribute('aria-busy', 'true');
  });
});
