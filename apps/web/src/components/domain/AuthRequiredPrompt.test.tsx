import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/render-with-providers';
import { AuthRequiredPrompt } from './AuthRequiredPrompt';

describe('AuthRequiredPrompt', () => {
  it('renders protected page heading and triggers sign-in navigation', async () => {
    const onSignIn = vi.fn();
    const user = userEvent.setup();

    renderWithProviders(
      <AuthRequiredPrompt
        pageTitle="Alert Rules"
        pageDescription="Manage workspace rules."
        onSignIn={onSignIn}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Alert Rules' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Go to Sign In' }));
    expect(onSignIn).toHaveBeenCalledOnce();
  });
});
