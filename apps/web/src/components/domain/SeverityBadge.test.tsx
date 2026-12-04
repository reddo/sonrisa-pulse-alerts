import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/render-with-providers';
import { SeverityBadge } from './SeverityBadge';

describe('SeverityBadge', () => {
  it('renders formatted severity labels across all three tiers', () => {
    renderWithProviders(
      <div className="flex gap-2">
        <SeverityBadge severity="critical" />
        <SeverityBadge severity="high" />
        <SeverityBadge severity="standard" />
      </div>,
    );

    expect(screen.getByText('Critical')).toBeInTheDocument();
    expect(screen.getByText('High')).toBeInTheDocument();
    expect(screen.getByText('Standard')).toBeInTheDocument();
  });
});
