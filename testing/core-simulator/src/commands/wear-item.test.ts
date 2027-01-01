import { expect, mock, test } from 'bun:test';
import type { Device } from '@vers/device';
import { wearItem } from './wear-item';

function setupTest() {
  const writeChoice = mock<Device['writeChoice']>(() => Promise.resolve({ kind: 'written' }));
  const rewards = [{ items: [{ id: 'first' }] }, { items: [{ id: 'second' }] }];

  return { writeChoice, rewards };
}

test.each([
  { item: 'drop-1', itemID: 'second' },
  { item: 'none', itemID: null },
])('it wears $item as $itemID', async (row) => {
  const ctx = setupTest();

  const answer = await wearItem(ctx, 'a', { slot: 'weapon', item: row.item }, ctx.rewards);

  expect(answer).toStrictEqual({ kind: 'written' });

  expect(ctx.writeChoice).toHaveBeenCalledWith({
    avatarID: 'a',
    kind: 'wear',
    body: { slot: 'weapon', itemID: row.itemID },
  });
});

test('it refuses a drop that the avatar has not won', async () => {
  const ctx = setupTest();

  const answer = await wearItem(ctx, 'a', { slot: 'weapon', item: 'drop-2' }, ctx.rewards);

  expect(answer).toStrictEqual({ kind: 'refused', reason: 'no-such-drop' });
  expect(ctx.writeChoice).not.toHaveBeenCalled();
});
