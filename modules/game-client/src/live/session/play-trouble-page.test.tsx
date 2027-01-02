import { expect, mock, test } from 'bun:test';
import { act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Play, PlayTrouble } from '../../device/types';
import { buildMockAvatar } from '../../test-utils/build-mock-avatar';
import { buildStubPlay } from '../../test-utils/build-stub-play';
import { createStubDevice } from '../../test-utils/create-stub-device';
import { openGame } from '../../test-utils/open-game';

test.each([
  { trouble: 'other-tab', title: 'Your offline game is open in another tab' },
  { trouble: 'silent', title: 'Your offline game stopped answering' },
  { trouble: 'failed', title: 'Your offline game didn’t start' },
] as const)('it says "$title" in place of the game for $trouble', async (row) => {
  const retry = mock<Play['trouble']['retry']>();
  const stub = createStubDevice(buildMockAvatar());

  const game = openGame({
    device: stub.device,
    path: '/explore',
    play: buildStubPlay({
      kind: 'offline',
      trouble: { read: () => row.trouble, subscribe: () => () => {}, retry },
    }),
  });

  const heading = await game.findByRole('heading', { level: 1 });

  await userEvent.click(game.getByRole('button', { name: 'Reload' }));

  expect(heading).toHaveTextContent(row.title);
  expect(retry).toHaveBeenCalledTimes(1);
  expect(game.getByRole('button', { name: 'Play with your account' })).toBeInTheDocument();
});

test('it updates the game for a save that only a newer version opens, and says when none came', async () => {
  const update = mock(() => Promise.resolve(false));
  const stub = createStubDevice(buildMockAvatar());

  const game = openGame({
    device: stub.device,
    path: '/explore',
    play: buildStubPlay({
      kind: 'offline',
      trouble: { read: () => 'newer', subscribe: () => () => {}, retry: () => {} },
    }),
    update,
  });

  const heading = await game.findByRole('heading', { level: 1 });

  await userEvent.click(game.getByRole('button', { name: 'Update' }));

  const failure = await game.findByRole('alert');

  expect(heading).toHaveTextContent('Your offline game needs a newer version');
  expect(failure).toHaveTextContent(/^No newer version came/u);
  expect(update).toHaveBeenCalledTimes(1);
});

test('it asks for no connection when the newer version is here already', async () => {
  const stub = createStubDevice(buildMockAvatar());

  const game = openGame({
    device: stub.device,
    path: '/explore',
    copy: { isSaved: true, hasUpdate: true },
    play: buildStubPlay({
      kind: 'offline',
      trouble: { read: () => 'newer', subscribe: () => () => {}, retry: () => {} },
    }),
  });

  const text = await game.findByText(/^A newer version of the game saved it/u);

  expect(text).toHaveTextContent(
    'A newer version of the game saved it. It stays saved. Update to play on.',
  );
});

test('it offers a newer version beside the trouble', async () => {
  const stub = createStubDevice(buildMockAvatar());

  const game = openGame({
    device: stub.device,
    path: '/explore',
    copy: { isSaved: true, hasUpdate: true },
    play: buildStubPlay({
      kind: 'offline',
      trouble: { read: () => 'failed', subscribe: () => () => {}, retry: () => {} },
    }),
  });

  await game.findByRole('heading', { name: 'Your offline game didn’t start' });

  expect(game.getByRole('button', { name: 'Update' })).toBeInTheDocument();
});

test('it opens the game by itself once the trouble is over', async () => {
  const listeners = new Set<() => void>();

  let trouble: PlayTrouble | null = 'other-tab';
  const stub = createStubDevice(buildMockAvatar());

  const game = openGame({
    device: stub.device,
    path: '/codex',
    play: buildStubPlay({
      kind: 'offline',
      trouble: {
        read: () => trouble,
        subscribe: (onChange) => {
          listeners.add(onChange);

          return () => {
            listeners.delete(onChange);
          };
        },
        retry: () => {},
      },
    }),
  });

  await game.findByRole('heading', { name: 'Your offline game is open in another tab' });

  act(() => {
    trouble = null;

    listeners.forEach((tell) => {
      tell();
    });
  });

  const heading = await game.findByRole('heading', { name: 'Codex' });

  expect(heading).toBeInTheDocument();
});
