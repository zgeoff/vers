import { expect, test } from 'bun:test';
import { unbuilt } from '@vers/caller';
import type { AvatarRows, FeatureLedger, GearRow } from '@vers/feature';
import { hashItemContent } from '@vers/item';
import type { Item, ItemContent } from '@vers/item';
import type { Batch, Completion, LedgerAnswer } from '@vers/ledger-contract';
import { createCraftingCalls } from './create-crafting-calls';

type Row =
  Parameters<ReturnType<typeof createCraftingCalls>['craft']>[0]['rows'] extends AvatarRows<
    infer Kept
  >
    ? Kept
    : never;

function setupTest() {
  const kept = new Map<string, Row>();

  const rows: AvatarRows<Row> = {
    read: (id) => kept.get(id) ?? null,
    update: (id, change) => {
      const next = change(kept.get(id) ?? null);

      if (next) {
        kept.set(id, next);
      }
    },
    list: unbuilt,
    updateAll: unbuilt,
  };

  const shared = { weight: 1, fits: ['sword'] };

  const content: ItemContent = {
    rarities: [],
    bases: [],
    affixes: [
      {
        ...shared,
        name: 'jagged',
        title: 'Jagged',
        group: 'bleeding',
        line: { stat: 'bleeding/chance', least: 200_000, most: 400_000 },
      },
      {
        ...shared,
        weight: 3,
        name: 'keen',
        title: 'Keen',
        group: 'damage',
        line: { stat: 'fight/damage', least: 2000, most: 4000 },
      },
    ],
    crafts: [
      {
        name: 'crafting/sharpen',
        title: 'Sharpen',
        fits: ['sword'],
        price: [{ name: 'gold', amount: 50 }],
        change: { kind: 'add', affixes: ['jagged', 'keen'] },
      },
      {
        name: 'smithy/temper',
        title: 'Temper',
        fits: ['sword'],
        price: [{ name: 'gold', amount: 1 }],
        change: { kind: 'add', affixes: ['keen'] },
      },
    ],
  };

  const sword: Item = {
    id: 'blade',
    base: 'iron',
    class: 'sword',
    rarity: 'common',
    slots: 2,
    affixes: [],
    baseLines: [],
    madeFrom: [],
  };

  const party = { kind: 'avatar', avatarID: 'ada' } as const;

  const done = {
    kind: 'done',
    moved: [
      { kind: 'count', count: { name: 'gold', amount: 50 }, from: party, to: null },
      { kind: 'item', itemID: 'blade', from: party, to: null },
      { kind: 'item', itemID: 'made', from: null, to: party },
    ],
  } as const;

  const state: { content: ItemContent; answer: LedgerAnswer; completion: Completion } = {
    content,
    answer: done,
    completion: { kind: 'absent' },
  };

  const batches: Array<Batch> = [];

  const ledger: FeatureLedger = {
    readItems: (ids) => {
      const found = ids.includes(sword.id) ? [sword] : [];

      return Promise.resolve(found);
    },
    readHold: unbuilt,
    listHolds: unbuilt,
    submit: (batch) => {
      batches.push(batch);

      return Promise.resolve(state.answer);
    },
  };

  const gear: Array<GearRow> = [{ kind: 'free', item: sword }];

  const player = {
    avatarID: 'ada',
    rows,
    readCompletion: () => Promise.resolve(state.completion),
    goods: { listGear: () => Promise.resolve(gear), readAccount: unbuilt },
  };

  const calls = createCraftingCalls({
    ledger,
    readItemContent: () => Promise.resolve(state.content),
  });

  const input = { itemID: 'blade', craft: 'crafting/sharpen' };
  const yes = { by: 'ada', signature: 'test', untilMs: 100 };

  const ask = {
    key: 'blade',
    moves: [
      {
        kind: 'burn',
        from: party,
        goods: { items: [], counts: [{ name: 'gold', amount: 50 }] },
      },
      {
        kind: 'craft',
        by: 'ada',
        itemID: 'blade',
        craft: 'crafting/sharpen',
        revision: hashItemContent(content),
      },
    ],
  } as const;

  // the same recipe at a price of 60
  const dearer: ItemContent = {
    ...content,
    crafts: content.crafts.map((craft) => ({ ...craft, price: [{ name: 'gold', amount: 60 }] })),
  };

  return {
    calls,
    player,
    gear,
    sword,
    content,
    dearer,
    state,
    batches,
    kept,
    input,
    yes,
    ask,
    done,
  };
}

test('it lists its own recipes, and what each can add to each item that it fits', async () => {
  const ctx = setupTest();

  ctx.gear.push(
    { kind: 'free', item: { ...ctx.sword, id: 'full', slots: 0 } },
    { kind: 'free', item: { ...ctx.sword, id: 'vest', class: 'body-armour' } },
    { kind: 'held', item: { ...ctx.sword, id: 'held', slots: 0 }, holdID: 'h', feature: 'market' },
  );

  const page = await ctx.calls.listOffers(ctx.player, { afterID: null });

  expect(page).toStrictEqual({
    revision: hashItemContent(ctx.content),
    recipes: [
      { craft: 'crafting/sharpen', title: 'Sharpen', price: [{ name: 'gold', amount: 50 }] },
    ],
    offers: [
      {
        itemID: 'blade',
        craft: 'crafting/sharpen',
        hasRoom: true,
        adds: [
          {
            affix: 'jagged',
            title: 'Jagged',
            stat: 'bleeding/chance',
            least: 200_000,
            most: 400_000,
            chance: 250_000,
          },
          {
            affix: 'keen',
            title: 'Keen',
            stat: 'fight/damage',
            least: 2000,
            most: 4000,
            chance: 750_000,
          },
        ],
      },
      { itemID: 'full', craft: 'crafting/sharpen', hasRoom: false, adds: [] },
      { itemID: 'held', craft: 'crafting/sharpen', hasRoom: false, adds: [] },
    ],
    nextID: null,
  });
});

test('it asks the player to pay and to change the item, and burns nothing yet', async () => {
  const ctx = setupTest();

  const answer = await ctx.calls.craft(ctx.player, { ...ctx.input, yes: null });

  expect(answer).toStrictEqual({ kind: 'needs-yes', ask: ctx.ask });
  expect(ctx.batches).toStrictEqual([]);
});

test('it sends the question that the player agreed to, once a publish has changed the price', async () => {
  const ctx = setupTest();

  await ctx.calls.craft(ctx.player, { ...ctx.input, yes: null });

  ctx.state.content = ctx.dearer;

  const answer = await ctx.calls.craft(ctx.player, { ...ctx.input, yes: ctx.yes });

  expect(answer).toStrictEqual(ctx.done);
  expect(ctx.batches).toStrictEqual([{ ...ctx.ask, consents: [ctx.yes] }]);
});

test('it asks for the new price when the player asks again', async () => {
  const ctx = setupTest();

  await ctx.calls.craft(ctx.player, { ...ctx.input, yes: null });

  ctx.state.content = ctx.dearer;

  const answer = await ctx.calls.craft(ctx.player, { ...ctx.input, yes: null });

  expect(answer).toMatchObject({
    kind: 'needs-yes',
    ask: { moves: [{ goods: { counts: [{ name: 'gold', amount: 60 }] } }, {}] },
  });
});

test.each([
  { why: 'craft-changed', kind: 'recipe-changed' },
  { why: 'no-such-craft', kind: 'does-not-fit' },
] as const)('it answers $kind when the ledger refuses with $why', async (row) => {
  const ctx = setupTest();

  await ctx.calls.craft(ctx.player, { ...ctx.input, yes: null });

  ctx.state.answer = { kind: 'refused', why: row.why };

  const answer = await ctx.calls.craft(ctx.player, { ...ctx.input, yes: ctx.yes });

  expect(answer).toStrictEqual({ kind: row.kind });
});

test('it gives the answer of a craft that went through, and sends no second one', async () => {
  const ctx = setupTest();

  ctx.state.completion = { kind: 'completed', receipt: ctx.done };

  const answer = await ctx.calls.craft(ctx.player, { ...ctx.input, yes: null });

  expect(answer).toStrictEqual(ctx.done);
  expect(ctx.batches).toStrictEqual([]);
});

test('it asks nothing while it cannot tell whether a craft went through', async () => {
  const ctx = setupTest();

  ctx.state.completion = { kind: 'unknown' };

  const answer = await ctx.calls.craft(ctx.player, { ...ctx.input, yes: null });

  expect(answer).toStrictEqual({ kind: 'unknown' });
});

test.each([
  { title: 'an item that is gone', itemID: 'gone', craft: 'crafting/sharpen' },
  { title: 'a recipe that is gone', itemID: 'blade', craft: 'crafting/other' },
  { title: "another feature's recipe", itemID: 'blade', craft: 'smithy/temper' },
])('it asks nothing for $title, and keeps no row', async (row) => {
  const ctx = setupTest();

  const answer = await ctx.calls.craft(ctx.player, {
    itemID: row.itemID,
    craft: row.craft,
    yes: null,
  });

  expect(answer).toStrictEqual({ kind: 'does-not-fit' });
  expect([...ctx.kept]).toStrictEqual([]);
});
