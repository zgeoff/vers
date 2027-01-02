import { expect, test } from 'bun:test';
import { checkCommittedBatch } from '@vers/ledger-checks';
import { observeLedger } from './observe-ledger';
import type { LedgerChange } from './src/observations/types';

// a market where ada has a sword and bo has the gold for it
function setupTest() {
  const approvals = new Map<string, unknown>();

  const ledger = observeLedger(approvals);
  const gold = { name: 'gold', amount: 5, grantID: 'grant' };

  const before = {
    items: [{ owner: 'ada', itemID: 'sword' }],
    counts: [{ owner: 'bo', ...gold }],
  };

  const sold = { items: [{ owner: 'bo', itemID: 'sword' }], counts: [{ owner: 'ada', ...gold }] };

  ledger.record({ goods: before, batches: [] });

  const record = (
    key: string,
    moves: ReadonlyArray<unknown>,
    agreedBy: ReadonlyArray<string>,
    goods: LedgerChange['goods'],
  ) => {
    const consents = agreedBy.map((by) => ({ by, untilMs: 10, signature: `${key} ${by}` }));

    for (const yes of consents) {
      approvals.set(yes.signature, { feature: 'market', key, moves, yes });
    }

    ledger.record({
      goods,
      batches: [
        {
          rowid: 1,
          feature: 'market',
          key,
          moves: JSON.stringify(moves),
          consents: JSON.stringify(consents),
          done_at_ms: 1,
        },
      ],
    });
  };

  const hold = {
    kind: 'hold',
    holdID: 'listing',
    owner: { kind: 'avatar', avatarID: 'ada' },
    itemID: 'sword',
    terms: [{ kind: 'sell', to: 'anyone', for: { name: 'gold', amount: 5 } }],
  };

  const sale = {
    kind: 'sell',
    holdID: 'listing',
    itemID: 'sword',
    to: 'bo',
    price: { name: 'gold', amount: 5 },
  };

  return {
    before,
    sold,
    hold,
    sale,
    record,
    readErrors: () => ledger.batches.map((batch) => checkCommittedBatch(batch)),
  };
}

test('it accepts a sale on the terms that the seller agreed to', () => {
  const ctx = setupTest();

  ctx.record('put up', [ctx.hold], ['ada'], ctx.before);
  ctx.record('buy', [ctx.sale], ['bo'], ctx.sold);

  expect(ctx.readErrors()).toStrictEqual([[], []]);
});

test('it finds an item that was set aside with no yes from its owner', () => {
  const ctx = setupTest();

  ctx.record('put up', [ctx.hold], [], ctx.before);

  expect(ctx.readErrors()).toStrictEqual([['consent ada']]);
});

test('it finds a sale at a price that the seller never agreed to', () => {
  const ctx = setupTest();
  const dear = { ...ctx.hold, terms: [{ ...ctx.hold.terms[0], for: { name: 'gold', amount: 9 } }] };

  ctx.record('put up', [dear], ['ada'], ctx.before);
  ctx.record('buy', [ctx.sale], ['ada', 'bo'], ctx.sold);

  expect(ctx.readErrors()).toStrictEqual([[], ['item sword', 'count ada/gold', 'count /gold']]);
});

test('it finds a sale to a player that the seller never named', () => {
  const ctx = setupTest();
  const closed = { ...ctx.hold, terms: [{ ...ctx.hold.terms[0], to: ['cy'] }] };

  ctx.record('put up', [closed], ['ada'], ctx.before);
  ctx.record('buy', [ctx.sale], ['bo'], ctx.sold);

  expect(ctx.readErrors()).toStrictEqual([[], ['item sword', 'count ada/gold', 'count /gold']]);
});

test('it finds a sale that the buyer never agreed to', () => {
  const ctx = setupTest();

  ctx.record('put up', [ctx.hold], ['ada'], ctx.before);
  ctx.record('buy', [ctx.sale], [], ctx.sold);

  expect(ctx.readErrors()).toStrictEqual([[], ['consent bo']]);
});

test('it finds a sale of an item that was already free again', () => {
  const ctx = setupTest();

  ctx.record('put up', [ctx.hold], ['ada'], ctx.before);
  ctx.record('take back', [{ kind: 'release', holdID: 'listing' }], [], ctx.before);
  ctx.record('buy', [ctx.sale], ['bo'], ctx.sold);

  expect(ctx.readErrors()).toStrictEqual([[], [], ['item sword', 'count ada/gold', 'count /gold']]);
});

test('it accepts an item that one batch sets aside and sells', () => {
  const ctx = setupTest();

  ctx.record('deal', [ctx.hold, ctx.sale], ['ada', 'bo'], ctx.sold);

  expect(ctx.readErrors()).toStrictEqual([[]]);
});

test('it finds a sale of an item that the same batch has just freed', () => {
  const ctx = setupTest();

  ctx.record('put up', [ctx.hold], ['ada'], ctx.before);
  ctx.record('buy', [{ kind: 'release', holdID: 'listing' }, ctx.sale], ['bo'], ctx.sold);

  expect(ctx.readErrors()).toStrictEqual([[], ['item sword', 'count ada/gold', 'count /gold']]);
});

test('it accepts a craft that burns one item and makes the one that its ID names', () => {
  const ctx = setupTest();
  const craft = { kind: 'craft', by: 'ada', itemID: 'sword', craft: 'smith/edge', revision: 'a' };
  const made = '131eb3bfc8b23b603e6a8309555f0e057643801f0c711f63fea7e2d515659243';

  ctx.record('sharpen', [craft], ['ada'], {
    items: [{ owner: 'ada', itemID: made }],
    counts: ctx.before.counts,
  });

  expect(ctx.readErrors()).toStrictEqual([[]]);
});

test('it finds a craft that left the old item behind, with no yes from its owner', () => {
  const ctx = setupTest();
  const craft = { kind: 'craft', by: 'ada', itemID: 'sword', craft: 'smith/edge', revision: 'a' };
  const made = '131eb3bfc8b23b603e6a8309555f0e057643801f0c711f63fea7e2d515659243';

  ctx.record('sharpen', [craft], [], {
    items: [...ctx.before.items, { owner: 'ada', itemID: made }],
    counts: ctx.before.counts,
  });

  expect(ctx.readErrors()).toStrictEqual([['consent ada', 'item sword']]);
});

test('it finds goods that left the seller beside a sale, with no yes for them', () => {
  const ctx = setupTest();

  const gift = {
    kind: 'give',
    from: { kind: 'avatar', avatarID: 'ada' },
    to: { kind: 'avatar', avatarID: 'bo' },
    goods: { items: [], counts: [{ name: 'gold', amount: 5 }] },
  };

  ctx.record('put up', [ctx.hold], ['ada'], ctx.before);

  ctx.record('buy', [ctx.sale, gift], ['bo'], {
    items: [{ owner: 'bo', itemID: 'sword' }],
    counts: ctx.before.counts,
  });

  expect(ctx.readErrors()).toStrictEqual([[], ['consent ada']]);
});
