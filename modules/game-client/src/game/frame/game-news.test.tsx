import { expect, mock, test } from 'bun:test';
import { waitFor } from '@testing-library/react';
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

test('it shows how far a catch-up has come, with no way to close it', async () => {
  const stub = createStubDevice(
    buildMockAvatar({ summary: { closes: [buildMockClose(), buildMockClose()] } }),
  );

  const game = openGame({ device: stub.device, path: '/explore' });

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: false,
      doing: { kind: 'catching-up', fromMs: 0, atMs: 1, toMs: 100_000 },
    },
  });

  const text = await game.findByText('Catching up… 2 fights so far.');

  expect(text).toBeInTheDocument();
  expect(game.queryByRole('button', { name: 'Close' })).toBeNull();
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

  expect([drop, total]).toBeArrayOfSize(2);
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
