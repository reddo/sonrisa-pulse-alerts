import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/render-with-providers';
import { SourceComplianceBadges } from './SourceComplianceBadges';

describe('SourceComplianceBadges', () => {
  it('surfaces health, delay warning, no-redistribution guardrail, and attribution requirement', () => {
    renderWithProviders(
      <SourceComplianceBadges
        healthStatus="degraded"
        delayMinutes={15}
        redistributionAllowed={false}
        attributionRequired={true}
      />,
    );

    expect(screen.getByText('Degraded')).toBeInTheDocument();
    expect(screen.getByText('Delayed 15m')).toBeInTheDocument();
    expect(screen.getByText('No Redistribution')).toBeInTheDocument();
    expect(screen.getByText('Attribution Required')).toBeInTheDocument();
  });

  it('omits warning pills when source has zero delay and unrestricted redistribution', () => {
    renderWithProviders(
      <SourceComplianceBadges
        healthStatus="healthy"
        delayMinutes={0}
        redistributionAllowed={true}
        attributionRequired={false}
      />,
    );

    expect(screen.getByText('Healthy')).toBeInTheDocument();
    expect(screen.queryByText(/Delayed/)).not.toBeInTheDocument();
    expect(screen.queryByText('No Redistribution')).not.toBeInTheDocument();
    expect(screen.queryByText('Attribution Required')).not.toBeInTheDocument();
  });
});
