import { expect, mock, test } from 'bun:test';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FormAction } from '../../lib/forms/types';
import { renderWithRouter } from '../../test-utils/render-with-router';
import { withRequestContext } from '../../test-utils/with-request-context';
import { AppSignInPanel } from './app-sign-in-panel';

function setupTest() {
  return {
    link: {
      challenge: 'c'.repeat(43),
      redirectAddress: 'http://127.0.0.1:4000/back',
      state: 's'.repeat(22),
    },
  };
}

test('it warns that the browser will be signed out before it signs in the app', async () => {
  const ctx = setupTest();

  await withRequestContext({}, async () => {
    renderWithRouter(<AppSignInPanel search={ctx.link} />);

    const button = await screen.findByRole('button', { name: 'Sign in to the app' });

    expect(button).toBeEnabled();
    expect(screen.getByText(/this browser will be signed out/u)).toBeInTheDocument();
  });
});

test('it sends the three parts of the link when the player agrees', async () => {
  const ctx = setupTest();
  const user = userEvent.setup();
  const sent: Array<FormData> = [];

  const action = mock<FormAction>((options) => {
    sent.push(options.data);

    return Promise.resolve(undefined);
  });

  await withRequestContext({}, async () => {
    renderWithRouter(<AppSignInPanel action={action} search={ctx.link} />);

    const button = await screen.findByRole('button', { name: 'Sign in to the app' });

    await user.click(button);
  });

  expect(sent.map((data) => Object.fromEntries(data))).toStrictEqual([ctx.link]);
});

test('it shows why a sign-in failed', async () => {
  const ctx = setupTest();
  const user = userEvent.setup();

  await withRequestContext({}, async () => {
    renderWithRouter(
      <AppSignInPanel
        action={() => Promise.resolve(new Response(null, { status: 500 }))}
        search={ctx.link}
      />,
    );

    const button = await screen.findByRole('button', { name: 'Sign in to the app' });

    await user.click(button);

    const alert = await screen.findByRole('alert');

    expect(alert).toHaveTextContent('Something went wrong. Please try again.');
  });
});

test.each([
  ['no challenge', { challenge: undefined }],
  ['no address', { redirectAddress: undefined }],
  ['a number for its state', { state: 12 }],
  ['an address on another computer', { redirectAddress: 'https://other.test/' }],
])('it offers no sign-in for a link with %s', async (_title, broken) => {
  const ctx = setupTest();

  await withRequestContext({}, async () => {
    renderWithRouter(<AppSignInPanel search={{ ...ctx.link, ...broken }} />);

    const heading = await screen.findByRole('heading', { name: /This link doesn/u });

    expect(heading).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
