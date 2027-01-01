import { expect, mock, test } from 'bun:test';
import { within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { buildMockFightingAvatar } from '../../test-utils/build-mock-fighting-avatar';
import { createStubDevice } from '../../test-utils/create-stub-device';
import { openGame } from '../../test-utils/open-game';

// 74
test('it asks for a new sign-in when the session ends, and play goes on', async () => {
  const openSignIn = mock(() => Promise.resolve(true));
  const stub = createStubDevice(buildMockFightingAvatar());
  const game = openGame({ device: stub.device, path: '/activity', openSignIn });

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: true,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'playing' },
    },
  });

  // the sheet covers whatever lies behind it
  const sheet = await game.findByRole('dialog', { name: 'Game panel' });
  const button = await within(sheet).findByRole('button', { name: 'Sign in' });

  await userEvent.click(button);

  expect(game.getByText(/^Your session has ended. Play goes on/u)).toBeInTheDocument();
  expect(game.readPath()).toBe('/activity');
  expect(openSignIn).toHaveBeenCalledTimes(1);
});

test('it says that signing in needs a connection, and stays on the screen', async () => {
  const stub = createStubDevice(buildMockFightingAvatar());

  const game = openGame({
    device: stub.device,
    path: '/activity',
    openSignIn: () => Promise.resolve(false),
  });

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: true,
      mustUpdate: false,
      isOffline: true,
      playsUntilMs: null,
      doing: { kind: 'playing' },
    },
  });

  const button = await game.findByRole('button', { name: 'Sign in' });

  await userEvent.click(button);

  const failure = await game.findByRole('alert');

  expect(failure).toHaveTextContent('This needs a connection. Try again once you are online.');
  expect(game.readPath()).toBe('/activity');
});
