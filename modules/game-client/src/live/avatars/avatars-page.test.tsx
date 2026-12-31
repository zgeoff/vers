import { expect, test } from 'bun:test';
import { waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { buildMockAvatar } from '../../test-utils/build-mock-avatar';
import { buildMockFightingAvatar } from '../../test-utils/build-mock-fighting-avatar';
import { createStubDevice } from '../../test-utils/create-stub-device';
import { openGame } from '../../test-utils/open-game';

test('it plays the avatar that the player picks and opens the map', async () => {
  const stub = createStubDevice(buildMockAvatar());
  const game = openGame({ device: stub.device, path: '/avatars', avatarID: null });

  const card = await game.findByRole('button', { name: /Sage/u });

  await userEvent.click(card);

  await waitFor(() => {
    expect(game.readPath()).toBe('/explore');
  });

  expect(game.chosen).toStrictEqual([null, 'sage']);
});

test('it names the avatar that is still out on an activity', async () => {
  const stub = createStubDevice(buildMockFightingAvatar(), {
    chooseAvatar: () => Promise.resolve({ kind: 'refused', reason: 'another-avatar-is-playing' }),
  });

  const game = openGame({ device: stub.device, path: '/avatars', avatarID: null });

  const card = await game.findByRole('button', { name: /Sage/u });

  await userEvent.click(card);

  const message = await game.findByRole('alert');

  expect(message).toHaveTextContent('Sage is out on an activity — finish or stop it to switch');
});

test('it says that an avatar never opened here needs a connection', async () => {
  const stub = createStubDevice(buildMockAvatar(), {
    chooseAvatar: () => Promise.resolve({ kind: 'refused', reason: 'needs-connection' }),
  });

  const game = openGame({ device: stub.device, path: '/avatars', avatarID: null });

  const card = await game.findByRole('button', { name: /Sage/u });

  await userEvent.click(card);

  const message = await game.findByRole('alert');

  expect(message).toHaveTextContent('Connect to the network');
});

// 63
test('it shows the avatar that another tab chose, once that one plays', async () => {
  const stub = createStubDevice(buildMockFightingAvatar());
  const game = openGame({ device: stub.device, path: '/codex', avatarID: 'rowan' });

  await game.findByRole('heading', { name: 'Codex' });

  stub.send({
    kind: 'status',
    status: { mustSignIn: false, mustUpdate: false, doing: { kind: 'playing' } },
  });

  await waitFor(() => {
    expect(game.chosen).toStrictEqual(['rowan', 'sage']);
  });
});
