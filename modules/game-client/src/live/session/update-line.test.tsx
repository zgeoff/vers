import { expect, mock, test } from 'bun:test';
import { waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { buildMockFightingAvatar } from '../../test-utils/build-mock-fighting-avatar';
import { createStubDevice } from '../../test-utils/create-stub-device';
import { openGame } from '../../test-utils/open-game';

test('it says that the game is too old to send its play, and updates once the player asks', async () => {
  const update = mock(() => {});

  const stub = createStubDevice(buildMockFightingAvatar(), {
    server: { listAvatars: () => Promise.resolve({ kind: 'app-outdated' }) },
  });

  const game = openGame({ device: stub.device, path: '/activity', update });

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: true,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'playing' },
    },
  });

  const text = await game.findByText(/^This version of the game is too old to send your play/u);

  const button = game.getByRole('button', { name: 'Update' });

  await userEvent.click(button);

  await waitFor(() => {
    expect(update).toHaveBeenCalledTimes(1);
  });

  expect(text).toBeInTheDocument();
});

test('it says that updating needs a connection before the device knows it has none', async () => {
  const update = mock(() => {});
  const stub = createStubDevice(buildMockFightingAvatar());
  const game = openGame({ device: stub.device, path: '/activity', update });

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: true,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'playing' },
    },
  });

  const button = await game.findByRole('button', { name: 'Update' });

  await userEvent.click(button);

  const failure = await game.findByRole('alert');

  expect(failure).toHaveTextContent('This needs a connection. Try again once you are online.');
  expect(update).not.toHaveBeenCalled();
});

test('it offers a newer version that waits, and opens it for nobody', async () => {
  const update = mock(() => {});
  const stub = createStubDevice(buildMockFightingAvatar());

  const game = openGame({
    device: stub.device,
    path: '/activity',
    copy: { isSaved: true, hasUpdate: true },
    update,
  });

  await expect(game.findByText('A new version of the game is ready.')).resolves.toBeInTheDocument();

  expect(update).not.toHaveBeenCalled();
});
