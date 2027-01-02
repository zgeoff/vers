import { expect, mock, onTestFinished, spyOn, test } from 'bun:test';
import { act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Play } from '../device/types';
import { listFeatures } from '../feature-host/list-features';
import { buildMockAvatar } from '../test-utils/build-mock-avatar';
import { buildStubPlay } from '../test-utils/build-stub-play';
import { createStubDevice } from '../test-utils/create-stub-device';
import { openGame } from '../test-utils/open-game';

// 11, 73
test('it opens and goes from screen to screen with no connection', async () => {
  const stub = createStubDevice(buildMockAvatar());
  const game = openGame({ device: stub.device, path: '/' });

  const link = await game.findByRole('link', { name: 'Avatar' });

  await userEvent.click(link);

  const heading = await game.findByRole('heading', { name: 'Sage' });

  expect(heading).toBeInTheDocument();
  expect(document.title).toBe('vers | Avatar');
  expect(game.visited).toStrictEqual(['/respite', '/avatar']);
});

test('it stays where the player went before the game knew whose it is', async () => {
  const unsent = Promise.withResolvers<{ accountID: string; fights: number; playedMs: number }>();
  const writeKnown = mock<Play['writeKnown']>();

  const stub = createStubDevice(buildMockAvatar(), {
    readUnsent: () => unsent.promise,
    server: { listAvatars: () => Promise.resolve({ kind: 'answered', value: [] }) },
  });

  const game = openGame({ device: stub.device, path: '/', play: buildStubPlay({ writeKnown }) });

  // a browser that draws the change between two screens shows the old one until it has begun
  const begin = mock<() => void>();
  const supports = spyOn(CSS, 'supports').mockReturnValue(true);

  onTestFinished(() => {
    supports.mockRestore();
    Reflect.deleteProperty(document, 'startViewTransition');
  });

  Object.assign(document, {
    startViewTransition: (options: Readonly<{ update: () => void }>) => {
      begin.mockImplementation(options.update);

      return { ready: Promise.resolve(), finished: Promise.resolve() };
    },
  });

  await userEvent.click(game.getByRole('link', { name: 'Codex' }));

  unsent.resolve({ accountID: 'account', fights: 0, playedMs: 0 });

  await waitFor(() => {
    expect(writeKnown).toHaveBeenCalled();
  });

  act(begin);

  await game.findByRole('heading', { name: 'Codex' });

  expect(document.title).toBe('vers | Codex');
  expect(game.visited).toStrictEqual(['/', '/codex']);
});

test('it says that an unknown address is no page, and leads back to the map', async () => {
  const stub = createStubDevice(buildMockAvatar());
  const game = openGame({ device: stub.device, path: '/nowhere' });

  await game.findByRole('heading', { name: 'This page doesn’t exist' });

  expect(document.title).toBe('vers | Page not found');
  expect(game.readPath()).toBe('/nowhere');

  await userEvent.click(game.getByRole('link', { name: 'Open the map' }));

  expect(game.readPath()).toBe('/explore');
});

test('it says that an unknown address is no page to a player who has signed out', async () => {
  const stub = createStubDevice(buildMockAvatar(), {
    readUnsent: () => Promise.resolve({ accountID: null, fights: 0, playedMs: 0 }),
  });

  const game = openGame({ device: stub.device, path: '/explore' });

  await game.findByText('Sign in to play');

  act(() => {
    game.open('/explore/node/1_0/nowhere');
  });

  expect(game.getByRole('heading', { name: 'This page doesn’t exist' })).toBeInTheDocument();
  expect(game.queryByText('Sign in to play')).not.toBeInTheDocument();
});

test('it lets the player pick a fight on the map with the 3D scene off', async () => {
  const stub = createStubDevice(buildMockAvatar());
  const game = openGame({ device: stub.device, path: '/explore', scene: 'off' });

  const fight = await game.findByRole('link', { name: 'Clear the waves' });

  expect(fight).toBeInTheDocument();
  expect(game.container.querySelectorAll('canvas')).toHaveLength(1);
  expect(game.queryByText(/^The map needs WebGL2/u)).not.toBeInTheDocument();
});

test('it says what the map needs where it cannot be drawn, and still offers a fight', async () => {
  const stub = createStubDevice(buildMockAvatar());
  const game = openGame({ device: stub.device, path: '/explore', scene: 'unsupported' });

  const fight = await game.findByRole('link', { name: 'Clear the waves' });

  expect(fight).toBeInTheDocument();
  expect(game.getByText(/^The map needs WebGL2/u)).toBeInTheDocument();
  expect(game.container.querySelectorAll('canvas')).toHaveLength(1);
});

test('it shows a button for each feature of the generated list', async () => {
  const stub = createStubDevice(buildMockAvatar());
  const game = openGame({ device: stub.device, path: '/codex' });

  await game.findByRole('heading', { name: 'Codex' });

  const hrefs = game.getAllByRole('link').map((link) => link.getAttribute('href'));

  expect(hrefs).toIncludeAllMembers(listFeatures().map((feature) => `/game${feature.path}`));
});

test.each([
  { title: 'with no avatar chosen', avatarID: null },
  { title: 'with one chosen that is not saved here', avatarID: 'sage' },
])('it says on Respite that the avatars could not be loaded, $title', async (row) => {
  const stub = createStubDevice(buildMockAvatar(), { listAvatars: () => Promise.resolve([]) });
  const game = openGame({ device: stub.device, path: '/respite', avatarID: row.avatarID });

  const failure = await game.findByText(/^Your avatars could not be loaded/u);

  expect(failure).toBeInTheDocument();
});

test('it closes a sheet onto the map', async () => {
  const stub = createStubDevice(buildMockAvatar());
  const game = openGame({ device: stub.device, path: '/codex' });

  await game.findByRole('heading', { name: 'Codex' });
  await userEvent.keyboard('{Escape}');

  await waitFor(() => {
    expect(game.readPath()).toBe('/explore');
  });
});

test('it asks a signed-out player to sign in, and says what that costs', async () => {
  const openSignIn = mock(() => Promise.resolve(true));

  const stub = createStubDevice(buildMockAvatar(), {
    readUnsent: () => Promise.resolve({ accountID: null, fights: 0, playedMs: 0 }),
  });

  const game = openGame({ device: stub.device, path: '/explore', openSignIn });

  const button = await game.findByRole('button', { name: 'Sign in' });

  await userEvent.click(button);

  expect(game.getByText(/hasn’t sent yet is lost/u)).toBeInTheDocument();
  expect(openSignIn).toHaveBeenCalledTimes(1);
});

test('it keeps its list of avatars for the other kind of play', async () => {
  const writeKnown = mock<Play['writeKnown']>();

  const stub = createStubDevice(buildMockAvatar(), {
    server: { listAvatars: () => Promise.resolve({ kind: 'answered', value: [] }) },
  });

  openGame({ device: stub.device, path: '/codex', play: buildStubPlay({ writeKnown }) });

  await waitFor(() => {
    expect(writeKnown).toHaveBeenLastCalledWith([
      { avatarID: 'sage', name: 'Sage', way: 'trade', level: 1 },
    ]);
  });
});

test('it leaves no avatar of an account in the list once the player has signed out', async () => {
  const writeKnown = mock<Play['writeKnown']>();

  const stub = createStubDevice(buildMockAvatar(), {
    readUnsent: () => Promise.resolve({ accountID: null, fights: 0, playedMs: 0 }),
  });

  const game = openGame({
    device: stub.device,
    path: '/codex',
    play: buildStubPlay({ writeKnown }),
  });

  await game.findByText('Sign in to play');

  expect(writeKnown.mock.calls).toStrictEqual([[[]]]);
});

test('it sends a player whose only avatar plays completely offline to the list', async () => {
  const stub = createStubDevice(buildMockAvatar(), {
    listAvatars: () => Promise.resolve([]),
    server: { listAvatars: () => Promise.resolve({ kind: 'answered', value: [] }) },
  });

  const game = openGame({
    device: stub.device,
    path: '/explore',
    avatarID: null,
    play: buildStubPlay({
      others: [{ avatarID: 'egret', name: 'Egret', way: 'self-found', level: 3 }],
    }),
  });

  const heading = await game.findByRole('heading', { name: 'Choose your avatar' });

  expect(heading).toBeInTheDocument();
});

test('it sends a player with no avatar to make one', async () => {
  const stub = createStubDevice(buildMockAvatar(), {
    listAvatars: () => Promise.resolve([]),
    server: { listAvatars: () => Promise.resolve({ kind: 'answered', value: [] }) },
  });

  const game = openGame({ device: stub.device, path: '/explore', avatarID: null });

  const heading = await game.findByRole('heading', { name: 'Create an Avatar' });

  expect(heading).toBeInTheDocument();
});

test('it keeps an avatar that is saved here and missing from what the server listed before', async () => {
  const stub = createStubDevice(buildMockAvatar(), {
    server: {
      listAvatars: () =>
        Promise.resolve({
          kind: 'answered',
          value: [
            { avatarID: 'rowan', name: 'Rowan', way: 'trade', xp: 0, level: 2, createdAtMs: 0 },
          ],
        }),
    },
  });

  const game = openGame({ device: stub.device, path: '/avatars' });

  await game.findByRole('button', { name: /Rowan/u });

  const saved = await game.findByRole('button', { name: /Sage/u });

  expect(saved).toBeInTheDocument();
  expect(game.chosen).toStrictEqual(['sage']);
});

test('it lets go of an avatar that the account no longer has', async () => {
  const stub = createStubDevice(buildMockAvatar(), {
    listAvatars: () => Promise.resolve([]),
    server: {
      listAvatars: () =>
        Promise.resolve({
          kind: 'answered',
          value: [
            { avatarID: 'rowan', name: 'Rowan', way: 'trade', xp: 0, level: 2, createdAtMs: 0 },
          ],
        }),
    },
  });

  const game = openGame({ device: stub.device, path: '/explore' });

  await game.findByRole('button', { name: /Rowan/u });

  expect(game.readPath()).toBe('/avatars');
  expect(game.chosen).toStrictEqual(['sage', null]);
});
