import { expect, mock, test } from 'bun:test';
import userEvent from '@testing-library/user-event';
import type { Play } from '../../device/types';
import { buildMockAvatar } from '../../test-utils/build-mock-avatar';
import { buildStubPlay } from '../../test-utils/build-stub-play';
import { createStubDevice } from '../../test-utils/create-stub-device';
import { openGame } from '../../test-utils/open-game';

test('it offers the game to a player with no account', async () => {
  const openOther = mock<Play['openOther']>();

  const stub = createStubDevice(buildMockAvatar(), {
    readUnsent: () => Promise.resolve({ accountID: null, fights: 0, playedMs: 0 }),
  });

  const game = openGame({
    device: stub.device,
    path: '/explore',
    play: buildStubPlay({ openOther }),
  });

  const button = await game.findByRole('button', { name: 'Play completely offline' });

  await userEvent.click(button);

  expect(openOther.mock.calls).toStrictEqual([[null]]);
});

test('it leads a player with no account back to an avatar that plays completely offline', async () => {
  const openOther = mock<Play['openOther']>();

  const stub = createStubDevice(buildMockAvatar(), {
    readUnsent: () => Promise.resolve({ accountID: null, fights: 0, playedMs: 0 }),
  });

  const game = openGame({
    device: stub.device,
    path: '/explore',
    play: buildStubPlay({
      openOther,
      others: [{ avatarID: 'egret', name: 'Egret', way: 'self-found', level: 3 }],
    }),
  });

  const button = await game.findByRole('button', { name: 'Play Egret, completely offline' });

  await userEvent.click(button);

  expect(openOther.mock.calls).toStrictEqual([['egret']]);
});

test('it offers no offline game where the browser can hold none', async () => {
  const stub = createStubDevice(buildMockAvatar(), {
    readUnsent: () => Promise.resolve({ accountID: null, fights: 0, playedMs: 0 }),
  });

  const game = openGame({
    device: stub.device,
    path: '/explore',
    play: buildStubPlay({ canPlayOffline: false }),
  });

  await game.findByRole('button', { name: 'Sign in' });

  expect(game.queryByRole('button', { name: /offline/u })).toBeNull();
});
