import { expect, mock, test } from 'bun:test';
import { waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DeviceInputs, DeviceLink, DeviceOutputs } from '@vers/device-contract';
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

// this tab read its lists before the other one made the avatar
test('it keeps the avatar that another tab made and plays', async () => {
  const rowan = { avatarID: 'rowan', name: 'Rowan', way: 'trade', level: 2 } as const;
  const sage = { avatarID: 'sage', name: 'Sage', way: 'trade', level: 1 } as const;
  const late = Promise.withResolvers<DeviceOutputs['listAvatars']>();
  const listAvatars = mock<DeviceLink['listAvatars']>(() => Promise.resolve([rowan]));

  const readAvatar = mock((_: DeviceInputs['readAvatar']) =>
    Promise.resolve(buildMockFightingAvatar()),
  );

  const stub = createStubDevice(buildMockFightingAvatar(), {
    listAvatars,
    readAvatar,
    server: {
      listAvatars: () =>
        Promise.resolve({ kind: 'answered', value: [{ ...rowan, xp: 0, createdAtMs: 0 }] }),
    },
  });

  const game = openGame({ device: stub.device, path: '/avatars', avatarID: 'rowan' });

  await game.findByRole('button', { name: /Rowan/u });

  // the page finds the avatar that plays before it has read its own list again
  listAvatars.mockImplementation(() => late.promise).mockResolvedValueOnce([rowan, sage]);
  readAvatar.mockClear();

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'playing' },
    },
  });

  await waitFor(() => {
    expect(readAvatar).toHaveBeenCalledWith({ avatarID: 'sage' });
  });

  late.resolve([rowan, sage]);

  await game.findByRole('button', { name: /Sage/u });

  await waitFor(() => {
    expect(game.chosen).toStrictEqual(['rowan', 'sage']);
  });
});

test('it shows the avatar that another tab made and plays when this tab had none', async () => {
  const stub = createStubDevice(buildMockFightingAvatar());
  const game = openGame({ device: stub.device, path: '/avatars', avatarID: null });

  await game.findByRole('button', { name: /Sage/u });

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'playing' },
    },
  });

  await waitFor(() => {
    expect(game.chosen).toStrictEqual([null, 'sage']);
  });
});

// 63
test('it shows the avatar that another tab chose, once that one plays', async () => {
  const stub = createStubDevice(buildMockFightingAvatar());
  const game = openGame({ device: stub.device, path: '/codex', avatarID: 'rowan' });

  await game.findByRole('heading', { name: 'Codex' });

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'playing' },
    },
  });

  await waitFor(() => {
    expect(game.chosen).toStrictEqual(['rowan', 'sage']);
  });
});
