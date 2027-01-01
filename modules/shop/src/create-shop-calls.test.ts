import { expect, test } from 'bun:test';
import { unbuilt } from '@vers/caller';
import type { AvatarRows, FeatureLedger, GearRow } from '@vers/feature';
import type { Ask, Batch, Completion, Consent, LedgerAnswer } from '@vers/ledger-contract';
import { createShopCalls } from './create-shop-calls';
import { examples } from './examples';

function setupTest() {
  const rows = new Map<string, { price: number }>();

  const offers: AvatarRows<{ price: number }> = {
    read: (id) => rows.get(id) ?? null,
    update: (id, change) => {
      const next = change(rows.get(id) ?? null);

      if (next) {
        rows.set(id, next);
      } else {
        rows.delete(id);
      }
    },
    list: unbuilt,
    updateAll: unbuilt,
  };

  const item = {
    id: 'blade',
    base: 'iron',
    class: 'sword',
    rarity: 'common',
    slots: 2,
    affixes: [],
    baseLines: [],
    madeFrom: [],
  };

  const gear: Array<GearRow> = [{ kind: 'free', item }];

  const player = {
    avatarID: 'ada',
    rows: offers,
    readCompletion: (key: string): Promise<Completion> => {
      if (state.uncertain) {
        return Promise.resolve({ kind: 'unknown' });
      }

      const result: Completion =
        state.paid && player.avatarID === 'ada' && key === 'blade'
          ? { kind: 'completed', receipt: done }
          : { kind: 'absent' };

      return Promise.resolve(result);
    },
    goods: { listGear: () => Promise.resolve(gear), readAccount: unbuilt },
  };

  const yes = { by: 'ada', signature: 'test', untilMs: 100 };
  const batches: Array<Batch> = [];
  const reads: Array<Array<string>> = [];
  const party = { kind: 'avatar', avatarID: 'ada' } as const;

  const done = {
    kind: 'done',
    moved: [
      { kind: 'item', itemID: 'blade', from: party, to: null },
      { kind: 'count', count: { name: 'gold', amount: 20 }, from: null, to: party },
    ],
  } as const;

  const state: { uncertain: boolean; paid: boolean; lost: boolean; refusal: LedgerAnswer | null } =
    { uncertain: false, paid: false, lost: false, refusal: null };

  const ledger: FeatureLedger = {
    readItems: (ids) => {
      reads.push([...ids]);

      const found = ids.includes(item.id) ? [item] : [];

      return Promise.resolve(found);
    },
    readHold: unbuilt,
    listHolds: unbuilt,
    submit: (batch) => {
      batches.push(batch);

      if (state.refusal) {
        return Promise.resolve(state.refusal);
      }

      if (batch.consents.length === 0) {
        return Promise.resolve({ kind: 'refused', why: 'no-consent' });
      }

      state.paid = true;

      return state.lost ? Promise.resolve({ kind: 'unknown' }) : Promise.resolve(done);
    },
  };

  const calls = createShopCalls(ledger);
  const sell = (consent: Consent | null) => calls.sell(player, { itemID: item.id, yes: consent });

  return { calls, player, sell, gear, item, rows, state, reads, batches, yes, done };
}

test('it schedules a sale of the first drop after the fight', () => {
  expect(examples).toStrictEqual([
    {
      name: 'Sell the first drop for gold',
      steps: [
        { kind: 'fight', activityID: 'map-fight', nodeID: '0_0' },
        { kind: 'call', feature: 'shop', name: 'listOffers', sent: { afterID: null } },
        { kind: 'call', feature: 'shop', name: 'sell', sent: { itemID: 'drop-0' } },
      ],
    },
  ]);
});

test('it lists only free priced gear', async () => {
  const ctx = setupTest();

  ctx.gear.push(
    { kind: 'free', item: { ...ctx.item, id: 'mail', class: 'body-armour', rarity: 'rare' } },
    {
      kind: 'held',
      item: { ...ctx.item, id: 'held' },
      holdID: 'h',
      feature: 'market',
    },
    { kind: 'free', item: { ...ctx.item, id: 'other', class: 'constructor' } },
  );

  const page = await ctx.calls.listOffers(ctx.player, { afterID: null });

  expect(page).toStrictEqual({
    offers: [
      { itemID: 'blade', base: 'iron', price: 20 },
      { itemID: 'mail', base: 'iron', price: 75 },
    ],
    nextID: null,
  });
});

test('it keeps the first confirmation across a price change and pays in one batch', async () => {
  const ctx = setupTest();
  const party = { kind: 'avatar', avatarID: 'ada' } as const;

  const ask: Ask = {
    key: 'blade',
    moves: [
      { kind: 'burn', from: party, goods: { items: ['blade'], counts: [] } },
      {
        kind: 'give',
        from: { kind: 'faucet', reason: 'bought blade' },
        to: party,
        goods: { items: [], counts: [{ name: 'gold', amount: 20 }] },
      },
    ],
  };

  const first = await ctx.sell(null);

  expect(first).toStrictEqual({ kind: 'needs-yes', ask });

  ctx.calls.prices.set('sword', 35);

  const second = await ctx.sell(null);

  expect(second).toStrictEqual({ kind: 'needs-yes', ask });

  const paid = await ctx.sell(ctx.yes);

  expect(paid).toStrictEqual(ctx.done);

  expect(ctx.batches).toStrictEqual([
    { ...ask, consents: [] },
    { ...ask, consents: [ctx.yes] },
  ]);
});

test('it recovers a lost payment after restoring older rows without repricing or resubmitting', async () => {
  const ctx = setupTest();

  await ctx.sell(null);

  ctx.state.lost = true;

  const lost = await ctx.sell(ctx.yes);

  expect(lost).toStrictEqual({ kind: 'unknown' });

  ctx.rows.clear();
  ctx.calls.prices.set('sword', 35);

  const recovered = await ctx.sell(null);

  expect(recovered).toStrictEqual(ctx.done);

  const retry = await ctx.sell(ctx.yes);

  expect(retry).toStrictEqual(ctx.done);

  ctx.player.avatarID = 'bo';

  const other = await ctx.sell(ctx.yes);

  expect(other).toStrictEqual({ kind: 'not-wanted' });
  expect(ctx.reads).toStrictEqual([['blade']]);
  expect(ctx.batches).toHaveLength(1);
  expect(ctx.rows.size).toBe(0);
});

test('it leaves unsigned and signed requests pending on uncertain completion', async () => {
  const ctx = setupTest();

  ctx.state.uncertain = true;

  const unsigned = await ctx.sell(null);

  expect(unsigned).toStrictEqual({ kind: 'unknown' });

  ctx.rows.set('blade', { price: 20 });

  const signed = await ctx.sell(ctx.yes);

  expect(signed).toStrictEqual({ kind: 'unknown' });
  expect(ctx.reads).toStrictEqual([]);
  expect(ctx.batches).toStrictEqual([]);
});

test.each([
  { kind: 'refused', why: 'over-daily-limit' },
  { kind: 'refused', why: 'held' },
  { kind: 'in-use', untilMs: 123 },
] as const)('it preserves %o and permits another attempt', async (refusal) => {
  const ctx = setupTest();

  await ctx.sell(null);

  ctx.state.refusal = refusal;

  const blocked = await ctx.sell(ctx.yes);

  expect(blocked).toStrictEqual(refusal);

  ctx.state.refusal = null;

  const retried = await ctx.sell(ctx.yes);

  expect(retried).toStrictEqual(ctx.done);
  expect(ctx.batches[1]).toStrictEqual(ctx.batches[0]);
});

test('it pages past a held last item even when there are no offers', async () => {
  const ctx = setupTest();

  ctx.gear.length = 0;

  for (let index = 0; index < 500; index++) {
    ctx.gear.push({
      kind: 'held',
      feature: 'market',
      holdID: String(index),
      item: { ...ctx.item, id: String(1000 + index) },
    });
  }

  const page = await ctx.calls.listOffers(ctx.player, { afterID: '0999' });

  expect(page).toStrictEqual({ offers: [], nextID: '1499' });
});

test('it limits the gold faucet and refuses to submit without an offer', async () => {
  const ctx = setupTest();

  const answer = await ctx.sell(ctx.yes);

  expect(answer).toStrictEqual({ kind: 'not-wanted' });
  expect(ctx.calls.faucetPerDay).toStrictEqual([{ name: 'gold', amount: 1_000_000 }]);
  expect(ctx.batches).toStrictEqual([]);
});

test('it asks again for the original moves if consent is refused', async () => {
  const ctx = setupTest();

  const first = await ctx.sell(null);

  ctx.state.refusal = { kind: 'refused', why: 'no-consent' };

  const retry = await ctx.sell(ctx.yes);

  expect(retry).toStrictEqual(first);
  expect(ctx.state.paid).toBeFalse();
});

test('it recovers a request that never arrived without using the old signature', async () => {
  const ctx = setupTest();

  const first = await ctx.sell(null);

  ctx.state.refusal = { kind: 'unknown' };

  const lost = await ctx.sell(ctx.yes);

  ctx.state.refusal = null;

  const reopened = await ctx.sell(null);

  expect(lost).toStrictEqual({ kind: 'unknown' });
  expect(reopened).toStrictEqual(first);
  expect(ctx.batches.at(-1)?.consents).toStrictEqual([]);
  expect(ctx.state.paid).toBeFalse();
});

test('it asks for the price of a rare item when it sells one', async () => {
  const ctx = setupTest();

  ctx.item.rarity = 'rare';

  const asked = await ctx.sell(null);

  expect(asked).toMatchObject({
    kind: 'needs-yes',
    ask: { moves: [{}, { goods: { counts: [{ name: 'gold', amount: 100 }] } }] },
  });
});
