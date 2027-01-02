import { expect, mock, test } from 'bun:test';
import userEvent from '@testing-library/user-event';
import { buildMockFightingAvatar } from '../../test-utils/build-mock-fighting-avatar';
import { createStubDevice } from '../../test-utils/create-stub-device';
import { openGame } from '../../test-utils/open-game';

test('it says that the game is too old to send its play, and updates once the player asks', async () => {
  const update = mock(() => Promise.resolve(true));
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

  const text = await game.findByText(/^This version of the game is too old to send your play/u);

  await userEvent.click(game.getByRole('button', { name: 'Update' }));

  expect(text).toBeInTheDocument();
  expect(update).toHaveBeenCalledTimes(1);
});

test('it offers an update when the avatar needs newer rules', async () => {
  const stub = createStubDevice(buildMockFightingAvatar());
  const game = openGame({ device: stub.device, path: '/activity' });

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'stopped', reason: 'update-needed' },
    },
  });

  const text = await game.findByText(/^This version of the game is too old to go on/u);

  expect(text).toBeInTheDocument();
  expect(game.getByRole('button', { name: 'Update' })).toBeInTheDocument();
});

test.each([
  ['it stays closed', () => Promise.resolve(false)],
  ['it breaks', () => Promise.reject(new Error('The disk is full'))],
])('it says that the newer version on this device could not open when %s', async (_why, update) => {
  const stub = createStubDevice(buildMockFightingAvatar());

  const game = openGame({
    device: stub.device,
    path: '/activity',
    copy: { isSaved: true, hasUpdate: true },
    update,
  });

  const button = await game.findByRole('button', { name: 'Update' });

  await userEvent.click(button);

  const failure = await game.findByRole('alert');

  expect(failure).toHaveTextContent(
    'The new version couldn’t open. If the game is open in another tab, close it. Then try again.',
  );

  expect(game.getByRole('button', { name: 'Update' })).toBeEnabled();
});

test('it says that the newer version downloads, on each screen that the player goes to', async () => {
  const downloading = Promise.withResolvers<boolean>();
  const stub = createStubDevice(buildMockFightingAvatar());

  const game = openGame({
    device: stub.device,
    path: '/activity',
    update: () => downloading.promise,
  });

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
  await userEvent.click(game.getByRole('link', { name: 'Explore' }));

  const pressed = await game.findByRole('button', { name: 'Updating…' });

  expect(game.readPath()).toBe('/explore');
  expect(pressed).toBeDisabled();
  expect(game.getByText(/^Downloading the new version/u)).toBeInTheDocument();
});

test('it offers a newer version that waits, and opens it for nobody', async () => {
  const update = mock(() => Promise.resolve(true));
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

test('it offers a newer version to a player who has signed out', async () => {
  const stub = createStubDevice(buildMockFightingAvatar(), {
    readUnsent: () => Promise.resolve({ accountID: null, fights: 0, playedMs: 0 }),
  });

  const game = openGame({
    device: stub.device,
    path: '/explore',
    copy: { isSaved: true, hasUpdate: true },
  });

  await game.findByRole('heading', { name: 'Sign in to play' });

  expect(game.getByRole('button', { name: 'Update' })).toBeInTheDocument();
});
