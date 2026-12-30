import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MantineProvider } from '@mantine/core';
import { MemoryRouter } from 'react-router-dom';

afterEach(() => vi.unstubAllGlobals());

it('shows that the email is taken instead of leaving the page', async () => {
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ code: 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL' }),
    { status: 422, headers: { 'Content-Type': 'application/json' } }));
  // The auth client keeps the fetch it finds at import time, so import after the stub
  const { RegisterPage } = await import('../../src/features/auth/RegisterPage');
  render(<MantineProvider><MemoryRouter><RegisterPage /></MemoryRouter></MantineProvider>);
  await userEvent.type(screen.getByLabelText(/auth\.name/), 'A');
  await userEvent.type(screen.getByLabelText(/auth\.email/), 'a@example.com');
  await userEvent.type(screen.getByLabelText(/auth\.password/), 'password1');
  await userEvent.click(screen.getByRole('button', { name: 'auth.createAccount' }));
  expect(await screen.findByText('auth.emailTaken')).toBeInTheDocument();
});
