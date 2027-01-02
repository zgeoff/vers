import { expect, mock, test } from 'bun:test';
import { waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DeviceInputs, DeviceLink, DeviceOutputs } from '@vers/device-contract';
import type { Play } from '../../device/types';
import { buildMockAvatar } from '../../test-utils/build-mock-avatar';
import { buildMockFightingAvatar } from '../../test-utils/build-mock-fighting-avatar';
import { buildStubPlay } from '../../test-utils/build-stub-play';
import { createStubDevice } from '../../test-utils/create-stub-device';
import { openGame } from '../../test-utils/open-game';

test('it lists an avatar that plays completely offline, and opens its game', async () => {
  const openOther = mock<Play['openOther']>();
  const stub = createStubDevice(buildMockAvatar());

  const game = openGame({
    device: stub.device,
    path: '/avatars',
    play: buildStubPlay({
      openOther,
      others: [{ avatarID: 'egret', name: 'Egret', way: 'self-found', level: 3 }],
    }),
  });

  const card = await game.findByRole('button', { name: /Egret.*Completely Offline/u });

  await userEvent.click(card);

  expect(openOther.mock.calls).toStrictEqual([['egret']]);
  expect(game.getByRole('button', { name: /Sage.*Trade/u })).toBeInTheDocument();
  expect(game.getAllByRole('button', { name: 'Rename' })).toHaveLength(1);
});

test('it leads from the offline game to the avatars of an account', async () => {
  const openOther = mock<Play['openOther']>();
  const stub = createStubDevice(buildMockAvatar());

  const game = openGame({
    device: stub.device,
    path: '/avatars',
    play: buildStubPlay({ kind: 'offline', openOther }),
  });

  const button = await game.findByRole('button', { name: 'See your account’s avatars' });

  await userEvent.click(button);

  expect(openOther.mock.calls).toStrictEqual([[null]]);
  expect(game.getByRole('button', { name: /Sage.*Completely Offline/u })).toBeInTheDocument();
});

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

test('it says that the game plays in another tab, where the player can switch', async () => {
  const stub = createStubDevice(buildMockAvatar(), {
    chooseAvatar: () => Promise.resolve({ kind: 'refused', reason: 'other-tab-plays' }),
  });

  const game = openGame({ device: stub.device, path: '/avatars', avatarID: null });

  const card = await game.findByRole('button', { name: /Sage/u });

  await userEvent.click(card);

  const message = await game.findByRole('alert');

  expect(message).toHaveTextContent('The game plays in another tab. Switch your avatar there.');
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

test('it renames an avatar from the list', async () => {
  let name = 'Sage';

  const renameAvatar = mock((input: DeviceInputs['server']['renameAvatar']) => {
    name = input.input.name;

    return Promise.resolve({ kind: 'answered', value: { kind: 'renamed' } } as const);
  });

  const stub = createStubDevice(buildMockAvatar(), {
    listAvatars: () => Promise.resolve([{ avatarID: 'sage', name, way: 'trade', level: 1 }]),
    server: { renameAvatar },
  });

  const game = openGame({ device: stub.device, path: '/avatars' });

  const rename = await game.findByRole('button', { name: 'Rename' });

  await userEvent.click(rename);

  const field = await game.findByLabelText('New name');

  await userEvent.clear(field);
  await userEvent.type(field, 'Rowan');
  await userEvent.click(game.getByRole('button', { name: 'Save name' }));

  const renamed = await game.findByRole('region', { name: 'Rowan' });

  expect(renamed).toBeInTheDocument();
  expect(game.queryByLabelText('New name')).toBeNull();

  expect(renameAvatar.mock.calls).toStrictEqual([
    [{ accountID: 'ada', input: { avatarID: 'sage', name: 'Rowan' } }],
  ]);
});

test('it says that the name is taken, and keeps what the player typed', async () => {
  const stub = createStubDevice(buildMockAvatar(), {
    server: {
      renameAvatar: () => Promise.resolve({ kind: 'answered', value: { kind: 'name-taken' } }),
    },
  });

  const game = openGame({ device: stub.device, path: '/avatars' });

  const rename = await game.findByRole('button', { name: 'Rename' });

  await userEvent.click(rename);

  const field = await game.findByLabelText('New name');

  await userEvent.clear(field);
  await userEvent.type(field, 'Rowan');
  await userEvent.click(game.getByRole('button', { name: 'Save name' }));

  const failure = await game.findByText('An avatar with that name already exists');

  expect(failure).toBeInTheDocument();
  expect(field).toHaveValue('Rowan');
});

test('it says that renaming and deleting need a connection', async () => {
  const stub = createStubDevice(buildMockAvatar());
  const game = openGame({ device: stub.device, path: '/avatars' });

  const rename = await game.findByRole('button', { name: 'Rename' });

  await userEvent.click(rename);

  const save = await game.findByRole('button', { name: 'Save name' });

  await userEvent.click(save);
  await game.findByText(/^Renaming an avatar needs a connection/u);
  await userEvent.click(game.getByRole('button', { name: 'Cancel' }));
  await userEvent.click(game.getByRole('button', { name: 'Delete' }));

  const field = await game.findByLabelText('Type Sage to delete it');

  await userEvent.type(field, 'Sage');
  await userEvent.click(game.getByRole('button', { name: 'Delete avatar' }));

  const failure = await game.findByText(/^Deleting an avatar needs a connection/u);

  expect(failure).toBeInTheDocument();
});

test('it deletes an avatar only once the player types its name', async () => {
  const deleteAvatar = mock((_: DeviceInputs['server']['deleteAvatar']) =>
    Promise.resolve({ kind: 'answered', value: { kind: 'deleted' } } as const),
  );

  const stub = createStubDevice(buildMockAvatar(), { server: { deleteAvatar } });
  const game = openGame({ device: stub.device, path: '/avatars' });

  const open = await game.findByRole('button', { name: 'Delete' });

  await userEvent.click(open);

  const field = await game.findByLabelText('Type Sage to delete it');

  await userEvent.type(field, 'sage');
  await userEvent.click(game.getByRole('button', { name: 'Delete avatar' }));
  await game.findByText(/^That isn’t its name/u);

  const callsBefore = deleteAvatar.mock.calls.length;

  await userEvent.clear(field);
  await userEvent.type(field, 'Sage');
  await userEvent.click(game.getByRole('button', { name: 'Delete avatar' }));

  await waitFor(() => {
    expect(field).not.toBeInTheDocument();
  });

  expect(callsBefore).toBe(0);

  expect(deleteAvatar.mock.calls).toStrictEqual([
    [{ accountID: 'ada', input: { avatarID: 'sage', name: 'Sage' } }],
  ]);
});

test('it keeps the question open while a deletion is on its way', async () => {
  const late = Promise.withResolvers<DeviceOutputs['server']['deleteAvatar']>();

  const stub = createStubDevice(buildMockAvatar(), {
    server: { deleteAvatar: () => late.promise },
  });

  const game = openGame({ device: stub.device, path: '/avatars' });

  const open = await game.findByRole('button', { name: 'Delete' });

  await userEvent.click(open);

  const field = await game.findByLabelText('Type Sage to delete it');

  await userEvent.type(field, 'Sage');
  await userEvent.click(game.getByRole('button', { name: 'Delete avatar' }));
  await userEvent.click(game.getByRole('button', { name: 'Keep it' }));

  const isOpenBefore = field.isConnected;

  late.resolve({ kind: 'answered', value: { kind: 'deleted' } });

  await waitFor(() => {
    expect(field).not.toBeInTheDocument();
  });

  expect(isOpenBefore).toBeTrue();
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
