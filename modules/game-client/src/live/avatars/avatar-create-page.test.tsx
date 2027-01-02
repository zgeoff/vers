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

test('it hands a completely offline avatar to the offline game, and asks no server', async () => {
  const createOther = mock<Play['createOther']>();
  const createAvatar = mock(() => Promise.resolve({ kind: 'no-answer' } as const));
  const stub = createStubDevice(buildMockAvatar(), { server: { createAvatar } });

  const game = openGame({
    device: stub.device,
    path: '/avatars/create',
    play: buildStubPlay({ createOther }),
  });

  const name = await game.findByLabelText('Name');

  await userEvent.type(name, 'Egret');
  await userEvent.click(game.getByRole('radio', { name: 'Completely Offline' }));
  await userEvent.click(game.getByRole('button', { name: 'Create Avatar' }));

  await waitFor(() => {
    expect(createOther.mock.calls).toStrictEqual([[{ name: 'Egret', way: 'offline' }]]);
  });

  expect(createAvatar).not.toHaveBeenCalled();
});

test('it makes the avatar that another page handed over, and keeps its name when it is taken', async () => {
  const createAvatar = mock((_: DeviceInputs['server']['createAvatar']) =>
    Promise.resolve({ kind: 'answered', value: { kind: 'name-taken' } } as const),
  );

  const stub = createStubDevice(buildMockAvatar(), { server: { createAvatar } });
  const takeNewAvatar = mock<Play['takeNewAvatar']>(() => null);

  takeNewAvatar.mockReturnValueOnce({ name: 'Egret', way: 'offline' });

  const game = openGame({
    device: stub.device,
    path: '/avatars/create',
    play: buildStubPlay({ kind: 'offline', takeNewAvatar }),
  });

  await game.findByText('An avatar with that name already exists');

  expect(game.getByLabelText('Name')).toHaveValue('Egret');
  expect(game.getByRole('radio', { name: 'Completely Offline' })).toBeChecked();

  expect(createAvatar.mock.calls).toStrictEqual([
    [
      {
        accountID: 'ada',
        input: { requestID: expect.any(String), name: 'Egret', way: 'self-found' },
      },
    ],
  ]);
});

test('it takes no form until the device has said who plays', async () => {
  const answer = Promise.withResolvers<DeviceOutputs['readUnsent']>();
  const stub = createStubDevice(buildMockAvatar(), { readUnsent: () => answer.promise });
  const game = openGame({ device: stub.device, path: '/avatars/create' });

  const button = await game.findByRole('button', { name: 'Create Avatar' });

  const wasDisabled = button.hasAttribute('disabled');

  answer.resolve({ accountID: 'ada', fights: 0, playedMs: 0 });

  await waitFor(() => {
    expect({ wasDisabled, isDisabled: button.hasAttribute('disabled') }).toStrictEqual({
      wasDisabled: true,
      isDisabled: false,
    });
  });
});

test('it makes an avatar and opens the map with it', async () => {
  const createAvatar = mock(
    (_: DeviceInputs['server']['createAvatar']): Promise<DeviceOutputs['server']['createAvatar']> =>
      Promise.resolve({
        kind: 'answered',
        value: {
          kind: 'created',
          avatar: {
            avatarID: 'sage',
            name: 'Sage',
            way: 'self-found',
            xp: 0,
            level: 1,
            createdAtMs: 0,
          },
        },
      }),
  );

  const stub = createStubDevice(buildMockAvatar(), { server: { createAvatar } });
  const game = openGame({ device: stub.device, path: '/avatars/create', avatarID: null });

  const name = await game.findByLabelText('Name');

  await userEvent.type(name, 'Sage');
  await userEvent.click(game.getByRole('radio', { name: 'Self-Found' }));
  await userEvent.click(game.getByRole('button', { name: 'Create Avatar' }));

  await waitFor(() => {
    expect(game.readPath()).toBe('/explore');
  });

  expect(createAvatar.mock.calls).toStrictEqual([
    [
      {
        accountID: 'ada',
        input: { requestID: expect.any(String), name: 'Sage', way: 'self-found' },
      },
    ],
  ]);

  expect(game.events.filter((event) => event.name === 'avatar_created')).toStrictEqual([
    { name: 'avatar_created' },
  ]);
});

test('it says that the avatar was made, in the list, while another one is out on an activity', async () => {
  const stub = createStubDevice(buildMockFightingAvatar(), {
    chooseAvatar: () => Promise.resolve({ kind: 'refused', reason: 'another-avatar-is-playing' }),
    server: {
      createAvatar: () =>
        Promise.resolve({
          kind: 'answered',
          value: {
            kind: 'created',
            avatar: {
              avatarID: 'bracken',
              name: 'Bracken',
              way: 'trade',
              xp: 0,
              level: 1,
              createdAtMs: 0,
            },
          },
        }),
    },
  });

  const game = openGame({ device: stub.device, path: '/avatars/create' });

  const name = await game.findByLabelText('Name');

  await userEvent.type(name, 'Bracken');
  await userEvent.click(game.getByRole('button', { name: 'Create Avatar' }));
  await game.findByRole('heading', { name: 'Choose your avatar' });

  expect(game.getByRole('status')).toHaveTextContent(
    'Bracken was made. Sage is out on an activity — finish or stop it to switch',
  );

  expect(game.readPath()).toBe('/avatars');
});

test('it says that the avatar was made when the list cannot load after that', async () => {
  const stub = createStubDevice(buildMockAvatar(), {
    listAvatars: () => Promise.resolve([]),
    chooseAvatar: () => Promise.resolve({ kind: 'refused', reason: 'needs-connection' }),
    server: {
      createAvatar: () =>
        Promise.resolve({
          kind: 'answered',
          value: {
            kind: 'created',
            avatar: {
              avatarID: 'bracken',
              name: 'Bracken',
              way: 'trade',
              xp: 0,
              level: 1,
              createdAtMs: 0,
            },
          },
        }),
    },
  });

  const game = openGame({ device: stub.device, path: '/avatars/create', avatarID: null });

  const name = await game.findByLabelText('Name');

  await userEvent.type(name, 'Bracken');
  await userEvent.click(game.getByRole('button', { name: 'Create Avatar' }));

  const news = await game.findByText(/^Bracken was made\./u);

  expect(news).toBeInTheDocument();
  expect(game.getByText(/could not be loaded/u)).toBeInTheDocument();
});

test('it sends the same request again after an answer that got lost', async () => {
  const inputs: Array<DeviceInputs['server']['createAvatar']['input']> = [];

  const stub = createStubDevice(buildMockAvatar(), {
    server: {
      createAvatar: (call) => {
        inputs.push(call.input);

        return Promise.resolve({ kind: 'no-answer' });
      },
    },
  });

  const game = openGame({ device: stub.device, path: '/avatars/create', avatarID: null });

  const name = await game.findByLabelText('Name');

  await userEvent.type(name, 'Sage');
  await userEvent.click(game.getByRole('button', { name: 'Create Avatar' }));
  await game.findByText(/needs a connection/u);
  await userEvent.click(game.getByRole('button', { name: 'Create Avatar' }));

  await waitFor(() => {
    expect(inputs).toHaveLength(2);
  });

  expect(inputs[1]).toStrictEqual(inputs[0]);
  expect(game.events).toStrictEqual([]);
});

test('it sends a request of its own for another name', async () => {
  const inputs: Array<DeviceInputs['server']['createAvatar']['input']> = [];

  const stub = createStubDevice(buildMockAvatar(), {
    server: {
      createAvatar: (call) => {
        inputs.push(call.input);

        return Promise.resolve({ kind: 'no-answer' });
      },
    },
  });

  const game = openGame({ device: stub.device, path: '/avatars/create', avatarID: null });

  const name = await game.findByLabelText('Name');

  await userEvent.type(name, 'Sage');
  await userEvent.click(game.getByRole('button', { name: 'Create Avatar' }));
  await game.findByText(/needs a connection/u);
  await userEvent.type(name, 'brush');
  await userEvent.click(game.getByRole('button', { name: 'Create Avatar' }));

  await waitFor(() => {
    expect(inputs.map((input) => input.name)).toStrictEqual(['Sage', 'Sagebrush']);
  });

  expect(inputs[1]?.requestID).not.toBe(inputs[0]?.requestID);
});

test('it sends the same request again for a name that was sent before another one', async () => {
  const inputs: Array<DeviceInputs['server']['createAvatar']['input']> = [];

  const stub = createStubDevice(buildMockAvatar(), {
    server: {
      createAvatar: (call) => {
        inputs.push(call.input);

        return Promise.resolve({ kind: 'no-answer' });
      },
    },
  });

  const game = openGame({ device: stub.device, path: '/avatars/create', avatarID: null });

  const name = await game.findByLabelText('Name');

  await userEvent.type(name, 'Sage');
  await userEvent.click(game.getByRole('button', { name: 'Create Avatar' }));
  await game.findByText(/needs a connection/u);
  await userEvent.type(name, 'brush');
  await userEvent.click(game.getByRole('button', { name: 'Create Avatar' }));
  await game.findByText(/needs a connection/u);
  await userEvent.clear(name);
  await userEvent.type(name, 'Sage');
  await userEvent.click(game.getByRole('button', { name: 'Create Avatar' }));

  await waitFor(() => {
    expect(inputs.map((input) => input.name)).toStrictEqual(['Sage', 'Sagebrush', 'Sage']);
  });

  expect(inputs[2]?.requestID).toBe(inputs[0]?.requestID);
});

test('it says that a name is taken', async () => {
  const stub = createStubDevice(buildMockAvatar(), {
    server: {
      createAvatar: () => Promise.resolve({ kind: 'answered', value: { kind: 'name-taken' } }),
    },
  });

  const game = openGame({ device: stub.device, path: '/avatars/create', avatarID: null });

  const name = await game.findByLabelText('Name');

  await userEvent.type(name, 'Sage');
  await userEvent.click(game.getByRole('button', { name: 'Create Avatar' }));

  const error = await game.findByText('An avatar with that name already exists');

  expect(error).toBeInTheDocument();
});

// the answer that made it got lost, and the page that sent it is gone
test('it says that the name is on an avatar of their own, which the list then shows', async () => {
  const sage = { avatarID: 'sage', name: 'Sage', way: 'trade', level: 1 } as const;
  const listAvatars = mock<DeviceLink['server']['listAvatars']>();

  listAvatars
    .mockResolvedValue({ kind: 'answered', value: [{ ...sage, xp: 0, createdAtMs: 0 }] })
    .mockResolvedValueOnce({ kind: 'answered', value: [] });

  const stub = createStubDevice(buildMockAvatar(), {
    listAvatars: () => Promise.resolve([]),
    server: {
      listAvatars,
      createAvatar: () => Promise.resolve({ kind: 'answered', value: { kind: 'name-taken' } }),
    },
  });

  const game = openGame({ device: stub.device, path: '/avatars/create', avatarID: null });

  const name = await game.findByLabelText('Name');

  await userEvent.type(name, 'sage');
  await userEvent.click(game.getByRole('button', { name: 'Create Avatar' }));

  const error = await game.findByText('You already have an avatar with that name');

  expect(error).toBeInTheDocument();

  await userEvent.click(game.getByRole('link', { name: 'Avatar' }));

  const own = await game.findByRole('button', { name: /Sage/u });

  expect(own).toBeInTheDocument();
});

test('it asks for a name of letters before it sends anything', async () => {
  const createAvatar = mock(() => Promise.resolve({ kind: 'no-answer' } as const));
  const stub = createStubDevice(buildMockAvatar(), { server: { createAvatar } });
  const game = openGame({ device: stub.device, path: '/avatars/create', avatarID: null });

  const name = await game.findByLabelText('Name');

  await userEvent.type(name, 'S4');
  await userEvent.click(game.getByRole('button', { name: 'Create Avatar' }));

  const error = await game.findByText(/3 to 16 letters/u);

  expect(error).toBeInTheDocument();
  expect(createAvatar).not.toHaveBeenCalled();
});
