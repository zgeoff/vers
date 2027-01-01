import { expect, mock, test } from 'bun:test';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NetworkFailureError } from '../../lib/offline/network-failure-error';
import { buildQueryClient } from '../../lib/query/build-query-client';
import { renderWithRouter } from '../../test-utils/render-with-router';
import { withRequestContext } from '../../test-utils/with-request-context';
import { SignOutForm } from './sign-out-form';

test.each([
  { state: 'nobody signed in to the game', gameAccountID: null },
  { state: 'another account in the game', gameAccountID: 'grace' },
])('it ends the session of the site, and clears what was read, with $state', async (row) => {
  const action = mock(() => Promise.resolve(undefined));
  const openGameSignOut = mock(() => {});
  const queryClient = buildQueryClient(() => {});

  queryClient.setQueryData(['row'], 'ada');

  await withRequestContext({}, async () => {
    renderWithRouter(
      <SignOutForm
        accountID="ada"
        action={action}
        openGameSignOut={openGameSignOut}
        readGameAccount={() => Promise.resolve(row.gameAccountID)}
      />,
      { queryClient },
    );

    const button = await screen.findByRole('button', { name: 'Log out' });

    await userEvent.click(button);

    await waitFor(() => {
      expect(queryClient.getQueryData(['row'])).toBeUndefined();
    });

    expect(action).toHaveBeenCalledOnce();
    expect(openGameSignOut).not.toHaveBeenCalled();
  });
});

test('it leaves the log-out to the game when the game has this account', async () => {
  const action = mock(() => Promise.resolve(undefined));
  const openGameSignOut = mock((_: string) => {});

  await withRequestContext({}, async () => {
    renderWithRouter(
      <SignOutForm
        accountID="ada"
        action={action}
        openGameSignOut={openGameSignOut}
        readGameAccount={() => Promise.resolve('ada')}
      />,
    );

    const button = await screen.findByRole('button', { name: 'Log out' });

    await userEvent.click(button);

    await waitFor(() => {
      expect(openGameSignOut.mock.calls).toStrictEqual([['ada']]);
    });

    expect(action).not.toHaveBeenCalled();
  });
});

test('it shows that log out did not finish, and can try again, when the call fails', async () => {
  const action = mock(() =>
    Promise.reject(new NetworkFailureError({ cause: new TypeError('Failed to fetch') })),
  );

  const queryClient = buildQueryClient(() => {});

  queryClient.setQueryData(['row'], 'ada');

  await withRequestContext({}, async () => {
    renderWithRouter(
      <SignOutForm accountID="ada" action={action} readGameAccount={() => Promise.resolve(null)} />,
      { queryClient },
    );

    const button = await screen.findByRole('button', { name: 'Log out' });

    await userEvent.click(button);

    const alert = await screen.findByRole('alert');

    expect(alert).toHaveTextContent('Log out didn’t finish. Check your connection and try again.');
    expect(queryClient.getQueryData<string>(['row'])).toBe('ada');
    expect(button).not.toBeDisabled();
  });
});
