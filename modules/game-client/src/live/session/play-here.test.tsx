import { expect, mock, test } from 'bun:test';
import { waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DeviceInputs } from '@vers/device-contract';
import { buildMockFightingAvatar } from '../../test-utils/build-mock-fighting-avatar';
import { createStubDevice } from '../../test-utils/create-stub-device';
import { openGame } from '../../test-utils/open-game';

// 51
test('it says that the game has left this device, and opens the avatar here again', async () => {
  const signIn = mock(() => {
    stub.send({
      kind: 'status',
      status: {
        mustSignIn: false,
        mustUpdate: false,
        isOffline: false,
        playsUntilMs: null,
        doing: { kind: 'idle' },
      },
    });

    return Promise.resolve({ kind: 'signed-in' } as const);
  });

  const chooseAvatar = mock((_: DeviceInputs['chooseAvatar']) =>
    Promise.resolve({ kind: 'chosen' } as const),
  );

  const stub = createStubDevice(buildMockFightingAvatar(), { signIn, chooseAvatar });
  const game = openGame({ device: stub.device, path: '/activity' });

  await game.findByRole('heading', { name: 'Engagement' });

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'signed-out' },
    },
  });

  const button = await game.findByRole('button', { name: 'Play here' });

  await userEvent.click(button);

  await waitFor(() => {
    expect(game.queryByText('Your game has left this device')).toBeNull();
  });

  expect(signIn).toHaveBeenCalledTimes(1);
  expect(chooseAvatar).toHaveBeenCalledTimes(2);
});

test('it lets the player open the settings and log out once the game has left this device', async () => {
  const endSession = mock((_: string) => Promise.resolve(true));
  const stub = createStubDevice(buildMockFightingAvatar());
  const game = openGame({ device: stub.device, path: '/activity', endSession });

  await game.findByRole('heading', { name: 'Engagement' });

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'signed-out' },
    },
  });

  const settings = await game.findByRole('link', { name: 'Open settings or log out' });

  await userEvent.click(settings);

  const logOut = await game.findByRole('button', { name: 'Log out' });

  await userEvent.click(logOut);

  await waitFor(() => {
    expect(endSession.mock.calls).toStrictEqual([['ada']]);
  });
});

test('it says that playing here needs a connection, and keeps its button', async () => {
  const stub = createStubDevice(buildMockFightingAvatar(), {
    signIn: () => Promise.resolve({ kind: 'stopped', reason: 'needs-connection' }),
  });

  const game = openGame({ device: stub.device, path: '/activity' });

  await game.findByRole('heading', { name: 'Engagement' });

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: false,
      isOffline: true,
      playsUntilMs: null,
      doing: { kind: 'signed-out' },
    },
  });

  const button = await game.findByRole('button', { name: 'Play here' });

  await userEvent.click(button);

  const failure = await game.findByRole('alert');

  expect(failure).toHaveTextContent('Playing here needs a connection');
  expect(button).toBeEnabled();
});
