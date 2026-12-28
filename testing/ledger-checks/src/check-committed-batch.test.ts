import { expect, test } from 'bun:test';
import { checkCommittedBatch } from './check-committed-batch';

function setupTest() {
  const item = { itemID: 'drop', owner: 'a' };
  const before = { items: [item], counts: [] };
  const gold = { owner: 'a', name: 'gold', amount: 3 };
  const after = { items: [], counts: [gold] };

  const moves = [
    { kind: 'item', itemID: 'drop', from: 'a', to: null },
    { kind: 'count', name: 'gold', from: null, to: 'a', amount: 3 },
  ] as const;

  const batch = { before, after, moves, consents: [{ owner: 'a', moves }] };

  return { batch, item, gold };
}

test('it accepts one authorized sale', () => {
  expect(checkCommittedBatch(setupTest().batch)).toStrictEqual([]);
});

test('it detects a second owner even for a newly minted item', () => {
  const ctx = setupTest();

  const record = {
    before: { items: [], counts: [] },
    after: { items: [ctx.item, { ...ctx.item, owner: 'b' }], counts: [] },
    moves: [{ kind: 'item', itemID: 'drop', from: null, to: 'a' }],
    consents: [],
  } as const;

  expect(checkCommittedBatch(record)).toContain('item drop');
});

test('it rejects a sale that changes the signed return', () => {
  const ctx = setupTest();
  const record = { ...ctx.batch, consents: [{ owner: 'a', moves: ctx.batch.moves.slice(0, 1) }] };

  expect(checkCommittedBatch(record)).toContain('consent a');
});

test('it detects a lost count after the item leaves', () => {
  const ctx = setupTest();
  const record = { ...ctx.batch, after: { items: [], counts: [] } };

  expect(checkCommittedBatch(record)).toContain('count a/gold');
});
