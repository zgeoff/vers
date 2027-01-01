import { expect, mock, test } from 'bun:test';
import { waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DeviceInputs, DeviceOutputs } from '@vers/device-contract';
import { buildMockAvatar } from '../../test-utils/build-mock-avatar';
import { buildMockClose } from '../../test-utils/build-mock-close';
import { createStubDevice } from '../../test-utils/create-stub-device';
import { openGame } from '../../test-utils/open-game';

// 51
test('it tells the player why play was lost, until they close it', async () => {
  const notices = [
    {
      id: 'notice',
      accountID: 'ada',
      avatarID: 'sage',
      reason: 'taken-over',
      lost: { fights: 1, playedMs: 60_000 },
    },
  ];

  const dismissNotice = mock((_: DeviceInputs['dismissNotice']) => {
    notices.pop();

    return Promise.resolve({ kind: 'saved' } as const);
  });

  const stub = createStubDevice(buildMockAvatar(), {
    readNotices: () => Promise.resolve([...notices]),
    dismissNotice,
  });

  const game = openGame({ device: stub.device, path: '/explore' });

  await game.findByRole('heading', { name: 'Playing on another device' });

  const text = game.getByText(/^You signed in/u);

  await userEvent.click(game.getByRole('button', { name: 'Close' }));

  await waitFor(() => {
    expect(game.queryByRole('dialog')).toBeNull();
  });

  expect(text).toHaveTextContent('You signed in on another device, and Sage went on from there.');
  expect(dismissNotice.mock.calls).toStrictEqual([[{ noticeID: 'notice' }]]);
});

// a tab can hold what it read for the account before
test('it shows no news of another account', async () => {
  const readNotices = mock(() =>
    Promise.resolve([
      { id: 'notice', accountID: 'bea', avatarID: null, reason: 'restored', lost: null },
    ]),
  );

  const stub = createStubDevice(
    buildMockAvatar({
      identity: { accountID: 'bea' },
      summary: { closes: [buildMockClose()] },
    }),
    {
      readNotices,
      readUnsent: () => Promise.resolve({ accountID: 'ada', fights: 0, playedMs: 0 }),
    },
  );

  const game = openGame({ device: stub.device, path: '/explore' });

  await waitFor(() => {
    expect(readNotices).toHaveBeenCalled();
  });

  await game.findByRole('link', { name: 'Settings' });

  expect(game.queryByRole('dialog')).toBeNull();
});

test('it tells nothing over the settings, where a sign-out asks its question', async () => {
  const readNotices = mock(() =>
    Promise.resolve([
      { id: 'notice', accountID: 'ada', avatarID: null, reason: 'restored', lost: null },
    ]),
  );

  const stub = createStubDevice(buildMockAvatar(), { readNotices });
  const game = openGame({ device: stub.device, path: '/settings' });

  await game.findByRole('button', { name: 'Log out' });

  expect(readNotices).not.toHaveBeenCalled();
});

// 52
test('it tells of a refused play before the time away that lost it', async () => {
  const away = buildMockAvatar({ summary: { closes: [buildMockClose({ state: 'lost' })] } });

  const stub = createStubDevice(away, {
    readNotices: () =>
      Promise.resolve([
        {
          id: 'notice',
          accountID: 'ada',
          avatarID: 'sage',
          reason: 'taken-over',
          lost: { fights: 1, playedMs: 60_000 },
        },
      ]),
  });

  const game = openGame({ device: stub.device, path: '/explore' });

  await game.findByRole('heading', { name: 'Playing on another device' });

  expect(game.queryByRole('heading', { name: 'Welcome back' })).toBeNull();
});

test('it says on each screen how far a catch-up has come, and covers none of them', async () => {
  const stub = createStubDevice(
    buildMockAvatar({
      summary: {
        absence: { id: 'away', fromMs: 0, cutoffMs: null, skippedMs: 0 },
        closes: [
          buildMockClose({ entryID: 'a', absenceID: 'before' }),
          buildMockClose({ entryID: 'b', absenceID: 'away' }),
          buildMockClose({ entryID: 'c', absenceID: 'away' }),
        ],
        levelUps: [
          { absenceID: 'before', count: 4 },
          { absenceID: 'away', count: 1 },
        ],
      },
    }),
  );

  const game = openGame({ device: stub.device, path: '/explore' });

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'catching-up', fromMs: 0, atMs: 3_600_000, toMs: 10_800_000 },
    },
  });

  const text = 'Catching up… 2 fights so far, 1 level gained. 2 h left to play.';

  await game.findByText(text);
  await userEvent.click(game.getByRole('link', { name: 'Codex' }));

  const sheet = await game.findByRole('dialog', { name: 'Game panel' });

  const dialogs = game.getAllByRole('dialog');

  expect(within(sheet).getByText(text)).toBeInTheDocument();
  expect(dialogs).toStrictEqual([sheet]);
});

test('it says that the run stopped because the device could not save, until the player closes it', async () => {
  const stub = createStubDevice(buildMockAvatar());
  const game = openGame({ device: stub.device, path: '/explore' });

  await game.findByRole('link', { name: 'Settings' });

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'stopped', reason: 'cannot-save' },
    },
  });

  const title = await game.findByRole('heading', { name: 'This device could not save' });

  await userEvent.click(game.getByRole('button', { name: 'Close' }));

  await waitFor(() => {
    expect(title).not.toBeInTheDocument();
  });

  expect(game.getByText(/^This device could not save, so play has stopped/u)).toBeInTheDocument();
});

test('it tells of a second fight that can’t go on after the player closed the news of one', async () => {
  const stub = createStubDevice(buildMockAvatar());
  const game = openGame({ device: stub.device, path: '/explore' });

  await game.findByRole('link', { name: 'Settings' });

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'stopped', reason: 'step-differs' },
    },
  });

  const close = await game.findByRole('button', { name: 'Close' });

  await userEvent.click(close);

  await waitFor(() => {
    expect(game.queryByRole('dialog')).toBeNull();
  });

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

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'stopped', reason: 'step-differs' },
    },
  });

  const second = await game.findByRole('heading', { name: 'This fight can’t go on' });

  expect(second).toBeInTheDocument();
});

test('it says that the rewards of a time away could not be loaded', async () => {
  const stub = createStubDevice(
    buildMockAvatar({
      summary: {
        closes: [buildMockClose({ entryID: 'one' })],
        levelUps: [{ absenceID: 'away', count: 2 }],
      },
    }),
  );

  const game = openGame({ device: stub.device, path: '/explore' });

  const failure = await game.findByText('Rewards could not be loaded.');

  expect(failure).toBeInTheDocument();
  expect(game.getByText(/2 levels/u)).toBeInTheDocument();
  expect(game.queryByText('Reading rewards…')).toBeNull();
});

test('it tells of no time away once the avatar has left this device', async () => {
  const stub = createStubDevice(buildMockAvatar());
  const game = openGame({ device: stub.device, path: '/explore' });

  await game.findByRole('link', { name: 'Settings' });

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

  stub.writeSave(buildMockAvatar({ summary: { closes: [buildMockClose()] } }));

  await game.findByRole('button', { name: 'Play here' });

  expect(game.queryByRole('heading', { name: 'Welcome back' })).toBeNull();
});

test('it shows what a time away gave, once', async () => {
  let saved = buildMockAvatar({
    summary: {
      closes: [
        buildMockClose({ entryID: 'one' }),
        buildMockClose({ entryID: 'two', state: 'unsent' }),
      ],
    },
  });

  const acknowledgeCloses = mock((_: DeviceInputs['acknowledgeCloses']) => {
    saved = buildMockAvatar();

    return Promise.resolve({ kind: 'saved' } as const);
  });

  const stub = createStubDevice(saved, {
    acknowledgeCloses,
    readAvatar: () => Promise.resolve(saved),
    server: {
      readRewards: () =>
        Promise.resolve({
          kind: 'answered',
          value: {
            kind: 'page',
            nextCursor: null,
            rewards: [
              { entryID: 'other', xp: 1, items: [], counts: [{ name: 'dust', amount: 9 }] },
              { entryID: 'one', xp: 5, items: [], counts: [{ name: 'gold', amount: 3 }] },
            ],
          },
        }),
    },
  });

  const game = openGame({ device: stub.device, path: '/explore' });

  const drop = await game.findByText('3 × gold');

  const total = game.getByText('While you were away: 2 fights, 2 kills, +10 XP.');

  await userEvent.click(game.getByRole('button', { name: 'Close' }));

  await waitFor(() => {
    expect(acknowledgeCloses.mock.calls).toStrictEqual([
      [{ avatarID: 'sage', historyID: 'history', displayedIDs: ['one', 'two'] }],
    ]);
  });

  expect(drop).not.toBeInTheDocument();
  expect(total).not.toBeInTheDocument();
  expect(game.queryByText('9 × dust')).toBeNull();
  expect(game.queryByRole('dialog')).toBeNull();
});

// 36
test('it starts the read of the rewards again when the game was restored between two pages', async () => {
  type Rewards = DeviceOutputs['server']['readRewards'];

  const pages: Array<Rewards> = [
    { kind: 'answered', value: { kind: 'page', nextCursor: 'more', rewards: [] } },
    { kind: 'answered', value: { kind: 'restart' } },
    {
      kind: 'answered',
      value: {
        kind: 'page',
        nextCursor: null,
        rewards: [{ entryID: 'one', xp: 5, items: [], counts: [{ name: 'gold', amount: 3 }] }],
      },
    },
  ];

  const stub = createStubDevice(
    buildMockAvatar({ summary: { closes: [buildMockClose({ entryID: 'one' })] } }),
    {
      server: {
        readRewards: () => Promise.resolve(pages.shift() ?? { kind: 'no-answer' }),
      },
    },
  );

  const game = openGame({ device: stub.device, path: '/explore' });

  const drop = await game.findByText('3 × gold');

  expect(drop).toBeInTheDocument();
  expect(pages).toStrictEqual([]);
});
