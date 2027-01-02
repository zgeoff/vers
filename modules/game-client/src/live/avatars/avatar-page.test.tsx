import { expect, mock, test } from 'bun:test';
import { act, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DeviceInputs, DeviceLink, ShownAvatar } from '@vers/device-contract';
import invariant from 'tiny-invariant';
import { buildMockAvatar } from '../../test-utils/build-mock-avatar';
import { buildMockFightingAvatar } from '../../test-utils/build-mock-fighting-avatar';
import { buildMockFrame } from '../../test-utils/build-mock-frame';
import { buildMockItem } from '../../test-utils/build-mock-item';
import { buildStubPlay } from '../../test-utils/build-stub-play';
import { createStubDevice } from '../../test-utils/create-stub-device';
import { openGame } from '../../test-utils/open-game';

function setupTest() {
  const user = userEvent.setup();

  const press = async (game: ReturnType<typeof openGame>, name: string) => {
    const button = await game.findByRole('button', { name });

    await user.click(button);
  };

  const sword = buildMockItem({ id: 'sword' });
  const sold = buildMockItem({ id: 'sold' });

  // a device whose player owns a free sword, and one that the shop holds
  const createOwner = (avatar: ShownAvatar, calls: Partial<Omit<DeviceLink, 'server' | 'watch'>>) =>
    createStubDevice(avatar, {
      ...calls,
      server: {
        readGoods: () =>
          Promise.resolve({
            kind: 'answered',
            value: {
              account: { economy: 'trade', counts: [], changeNumber: 1 },
              gear: [
                { kind: 'free', item: sword },
                { kind: 'held', item: sold, feature: 'shop', holdID: 'a' },
              ],
            },
          }),
      },
    });

  return { press, createOwner };
}

test('it puts on an item that the player picks, and shows it in its slot', async () => {
  const ctx = setupTest();

  const writeChoice = mock((_: DeviceInputs['writeChoice']) => {
    stub.writeSave(
      buildMockAvatar({
        gear: {
          worn: { weapon: 'sword' },
          ready: [{ itemID: 'sword', class: 'sword', lines: [] }],
        },
      }),
    );

    return Promise.resolve({ kind: 'written' } as const);
  });

  const stub = ctx.createOwner(buildMockAvatar(), { writeChoice });
  const game = openGame({ device: stub.device, path: '/avatar' });

  // only the free item has the second button
  await ctx.press(game, 'Choose weapon');
  await ctx.press(game, 'Wear');
  await game.findByRole('button', { name: 'Take off' });

  const slot = within(game.getByRole('region', { name: 'Weapon' }));

  expect(slot.getByText('Common Rusty sword')).toBeVisible();

  expect(writeChoice.mock.calls).toStrictEqual([
    [{ avatarID: 'sage', kind: 'wear', body: { slot: 'weapon', itemID: 'sword' } }],
  ]);
});

test('it keeps a slot open that the player opened while an item went on in another', async () => {
  const ctx = setupTest();
  const answer = Promise.withResolvers<{ kind: 'written' }>();

  const stub = ctx.createOwner(buildMockAvatar(), {
    writeChoice: () => answer.promise,
    readContent: async () => {
      const content = await createStubDevice(buildMockAvatar()).device.readContent({
        avatarID: 'sage',
      });

      invariant(content && 'slots' in content);

      return {
        ...content,
        slots: [...content.slots, { slot: 'vest', title: 'Vest', takes: ['vest'] }],
      };
    },
  });

  const game = openGame({ device: stub.device, path: '/avatar' });

  await ctx.press(game, 'Choose weapon');
  await ctx.press(game, 'Wear');
  await ctx.press(game, 'Close');
  await ctx.press(game, 'Choose vest');

  await act(async () => {
    answer.resolve({ kind: 'written' });

    await answer.promise;
  });

  expect(game.getByRole('dialog', { name: 'Vest' })).toBeVisible();
});

test('it takes an item off', async () => {
  const ctx = setupTest();

  const writeChoice = mock((_: DeviceInputs['writeChoice']) =>
    Promise.resolve({ kind: 'written' } as const),
  );

  const worn = { worn: { weapon: 'sword' } };
  const stub = ctx.createOwner(buildMockAvatar({ gear: worn }), { writeChoice });
  const game = openGame({ device: stub.device, path: '/avatar' });

  await ctx.press(game, 'Take off');

  await waitFor(() => {
    expect(writeChoice.mock.calls).toStrictEqual([
      [{ avatarID: 'sage', kind: 'wear', body: { slot: 'weapon', itemID: null } }],
    ]);
  });
});

test('it takes an item off from a slot that the game no longer has', async () => {
  const ctx = setupTest();

  const writeChoice = mock((_: DeviceInputs['writeChoice']) =>
    Promise.resolve({ kind: 'written' } as const),
  );

  const worn = { worn: { helmet: 'sword' } };
  const stub = ctx.createOwner(buildMockAvatar({ gear: worn }), { writeChoice });
  const game = openGame({ device: stub.device, path: '/avatar' });

  await ctx.press(game, 'Take off');

  await waitFor(() => {
    expect(writeChoice.mock.calls).toStrictEqual([
      [{ avatarID: 'sage', kind: 'wear', body: { slot: 'helmet', itemID: null } }],
    ]);
  });
});

test('it says why an item can’t go on, and what to do', async () => {
  const ctx = setupTest();

  const stub = ctx.createOwner(buildMockAvatar(), {
    writeChoice: () => Promise.resolve({ kind: 'refused', reason: 'stage-version-differs' }),
  });

  const game = openGame({ device: stub.device, path: '/avatar' });

  await ctx.press(game, 'Choose weapon');
  await ctx.press(game, 'Wear');

  const alert = await game.findByRole('alert');

  expect(alert).toHaveTextContent(
    'The game was updated during this fight. Choose again once the fight ends.',
  );
});

test('it keeps an item ready for when there is no connection', async () => {
  const ctx = setupTest();

  const prepareGear = mock((_: DeviceInputs['prepareGear']) =>
    Promise.resolve({ kind: 'ready' } as const),
  );

  const stub = ctx.createOwner(buildMockAvatar(), { prepareGear });
  const game = openGame({ device: stub.device, path: '/avatar' });

  await ctx.press(game, 'Choose weapon');
  await ctx.press(game, 'Keep ready offline');

  await waitFor(() => {
    expect(prepareGear.mock.calls).toStrictEqual([[{ avatarID: 'sage', itemID: 'sword' }]]);
  });
});

test('it offers no way to keep an item ready in a completely offline game', async () => {
  const ctx = setupTest();
  const stub = ctx.createOwner(buildMockAvatar(), {});

  const game = openGame({
    device: stub.device,
    path: '/avatar',
    play: buildStubPlay({ kind: 'offline' }),
  });

  await ctx.press(game, 'Choose weapon');
  await game.findByRole('button', { name: 'Wear' });

  expect(game.queryByRole('button', { name: 'Keep ready offline' })).toBeNull();
});

test('it chooses the other skill, and offers no choice of the one in use', async () => {
  const ctx = setupTest();

  const writeChoice = mock((_: DeviceInputs['writeChoice']) =>
    Promise.resolve({ kind: 'written' } as const),
  );

  const stub = createStubDevice(buildMockAvatar(), { writeChoice });
  const game = openGame({ device: stub.device, path: '/avatar' });

  await ctx.press(game, 'Choose Heavy swing');

  expect(game.queryByRole('button', { name: 'Choose Swing' })).toBeNull();

  expect(writeChoice.mock.calls).toStrictEqual([
    [{ avatarID: 'sage', kind: 'choose-skill', body: { skillID: 'heavy' } }],
  ]);
});

test('it raises the XP while a fight goes on', async () => {
  const avatar = buildMockFightingAvatar({
    core: { xp: 40, openStage: { id: '0_0:0:1', activityID: 'map-fight' } },
  });

  const stub = createStubDevice(avatar);
  const game = openGame({ device: stub.device, path: '/avatar' });

  const xp = await game.findByText('XP: 40');

  stub.send(
    buildMockFrame({
      stageID: '0_0:0:1',
      frame: { total: { xp: 5, drops: [], figures: [] } },
    }),
  );

  await waitFor(() => {
    expect(xp).toHaveTextContent('XP: 45');
  });
});

test('it shows the next fight beside the running one', async () => {
  const running = {
    level: 1,
    lines: [{ stat: 'fight/life', amount: 200_000 }],
    skills: [{ id: 'weapon', leastMilli: 14_000, mostMilli: 14_000, attackMs: 1250 }],
  };

  const stub = createStubDevice(
    buildMockAvatar({
      play: {
        core: {
          shape: 2,
          xp: 0,
          playedMs: 0,
          openStage: { id: '0_0:0:0', input: { avatars: [{ id: 'sage', build: running }] } },
          runBreak: null,
        },
      },
      build: { ...running, lines: [...running.lines, { stat: 'fight/damage', amount: 2000 }] },
    }),
  );

  const game = openGame({ device: stub.device, path: '/avatar' });

  const row = await game.findByRole('row', { name: /^Damage/u });

  expect(row).toHaveTextContent('Damage1416');
});
