import { expect, mock, test } from 'bun:test';
import { within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DeviceInputs } from '@vers/device-contract';
import invariant from 'tiny-invariant';
import { buildMockAvatar } from '../../test-utils/build-mock-avatar';
import { buildMockItem } from '../../test-utils/build-mock-item';
import { createStubDevice } from '../../test-utils/create-stub-device';
import { openGame } from '../../test-utils/open-game';

test('it lists what the player owns in plain words, and marks what is worn or in use', async () => {
  const avatar = buildMockAvatar({
    gear: { worn: { weapon: 'worn' }, ready: [{ itemID: 'worn', class: 'sword', lines: [] }] },
  });

  const stub = createStubDevice(avatar, {
    server: {
      readGoods: () =>
        Promise.resolve({
          kind: 'answered',
          value: {
            account: {
              economy: 'trade',
              counts: [
                { name: 'gold', amount: 1234, grantID: 'grant' },
                { name: 'wolf-claw', amount: 0, grantID: 'grant' },
              ],
              changeNumber: 1,
            },
            gear: [
              { kind: 'held', item: buildMockItem({ id: 'sold' }), feature: 'shop', holdID: 'a' },
              { kind: 'held', item: buildMockItem({ id: 'worn' }), feature: 'play', holdID: 'b' },
            ],
          },
        }),
    },
  });

  const game = openGame({ device: stub.device, path: '/stash' });

  const items = await game.findAllByRole('listitem');

  expect(items.map((item) => item.textContent)).toStrictEqual([
    'Common Rusty sword+2 damageWorn',
    'Common Rusty sword+2 damageIn use',
  ]);

  const counts = game.getAllByRole('definition').map((count) => count.textContent);

  expect(counts).toStrictEqual(['1,234']);
});

test('it reads every page of a stash of thousands, and shows them a hundred at a time', async () => {
  const gear = Array.from({ length: 1200 }, (_, index) => ({
    kind: 'free' as const,
    item: buildMockItem({ id: `item-${String(index).padStart(4, '0')}` }),
  }));

  const readGoods = mock((call: DeviceInputs['server']['readGoods']) => {
    const start = gear.findIndex((row) => row.item.id === call.input.afterID) + 1;

    return Promise.resolve({
      kind: 'answered' as const,
      value: {
        account: { economy: 'trade', counts: [], changeNumber: 1 },
        gear: gear.slice(start, start + 500),
      },
    });
  });

  const stub = createStubDevice(buildMockAvatar(), { server: { readGoods } });
  const game = openGame({ device: stub.device, path: '/stash' });

  const [more] = await game.findAllByRole('button', { name: 'Show more (1100 left)' });

  invariant(more);

  await userEvent.click(more);

  const list = within(game.getByRole('tabpanel', { name: 'All (1200)' }));

  expect(list.getAllByRole('listitem')).toHaveLength(200);
});

test('it reads the stash again from the start when a fight is paid between two pages', async () => {
  const before = Array.from({ length: 501 }, (_, index) => ({
    kind: 'free' as const,
    item: buildMockItem({ id: `item-${String(index).padStart(4, '0')}` }),
  }));

  const after = [{ kind: 'free' as const, item: buildMockItem({ id: 'a-new-one' }) }, ...before];

  const readGoods = mock((call: DeviceInputs['server']['readGoods']) => {
    const gear = readGoods.mock.calls.length === 1 ? before : after;
    const start = gear.findIndex((row) => row.item.id === call.input.afterID) + 1;

    return Promise.resolve({
      kind: 'answered' as const,
      value: {
        account: { economy: 'trade', counts: [], changeNumber: gear.length },
        gear: gear.slice(start, start + 500),
      },
    });
  });

  const stub = createStubDevice(buildMockAvatar(), { server: { readGoods } });
  const game = openGame({ device: stub.device, path: '/stash' });

  const all = await game.findByRole('tab', { name: /^All/u });

  expect(all).toHaveTextContent('All (502)');
});

test('it shows what a fight won when the page never saw that fight wait for its pay', async () => {
  const readGoods = mock(() =>
    Promise.resolve({
      kind: 'answered' as const,
      value: {
        account: { economy: 'trade' as const, counts: [], changeNumber: 1 },
        gear:
          readGoods.mock.calls.length === 1
            ? []
            : [{ kind: 'free' as const, item: buildMockItem({ id: 'won' }) }],
      },
    }),
  );

  const stub = createStubDevice(buildMockAvatar(), { server: { readGoods } });
  const game = openGame({ device: stub.device, path: '/stash' });

  await game.findByRole('tab', { name: 'All (0)' });

  // the save lists no unpaid fight before the fight ends, and none after its pay
  stub.writeSave(buildMockAvatar({ sent: { settledID: 'fight' } }));

  const item = await game.findByRole('listitem');

  expect(item).toHaveTextContent('Rusty sword');
});

test.each([
  { title: 'gives no answer', readGoods: () => Promise.resolve({ kind: 'no-answer' } as const) },
  { title: 'cannot be asked', readGoods: () => Promise.reject(new Error('The link broke')) },
])('it lists what the device keeps ready when the game $title', async (testCase) => {
  const avatar = buildMockAvatar({
    gear: {
      ready: [{ itemID: 'sword', class: 'sword', lines: [{ stat: 'fight/damage', amount: 2000 }] }],
    },
  });

  const stub = createStubDevice(avatar, { server: { readGoods: testCase.readGoods } });
  const game = openGame({ device: stub.device, path: '/stash' });

  const item = await game.findByRole('listitem');

  expect(item).toHaveTextContent('Weapon+2 damageReady offline');

  expect(
    game.getByText('The game could not be reached, so only what this device keeps ready is here.'),
  ).toBeVisible();
});
