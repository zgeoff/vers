import { buildMockState } from './build-mock-state';
import type { Checks } from './register-ledger-cases';

export function registerSales(suite: Checks) {
  const test = suite.test;
  const expect = suite.expect;
  const setupTest = suite.setupTest;

  test('#decideBatch sells for exactly the agreed price with only the buyer signing', () => {
    const ada = { kind: 'avatar', avatarID: 'ada' } as const;

    const sword = {
      id: 'sword',
      base: 'steel',
      class: 'weapon',
      rarity: 'common',
      slots: 2,
      baseLines: [],
      affixes: [],
      madeFrom: [],
    };

    const initial = buildMockState({
      items: [{ item: sword, owner: 'ada' }],
      balances: [{ owner: 'bo', name: 'gold', amount: 100, grantID: 'first' }],
    });

    const gold = { name: 'gold', amount: 10 };
    const term = { kind: 'sell', to: ['bo'], for: gold } as const;
    const sale = { kind: 'sell', to: 'bo', holdID: 'listing', itemID: 'sword', price: gold };

    const hold = {
      owner: ada,
      itemID: 'sword',
      holdID: 'listing',
      terms: [term],
      feature: 'market',
      endedAtMs: null,
    };

    const listed = { ...initial, holds: [hold] };
    const submit = setupTest();

    const result = submit(
      { nowMs: 100, expiresAtMs: 101, start: listed },
      [sale],
      {},
      { by: ['bo'] },
    );

    const moved = [
      {
        kind: 'item',
        itemID: 'sword',
        from: { kind: 'avatar', avatarID: 'ada' },
        to: { kind: 'avatar', avatarID: 'bo' },
      },
      {
        kind: 'count',
        count: gold,
        from: { kind: 'avatar', avatarID: 'bo' },
        to: { kind: 'avatar', avatarID: 'ada' },
      },
    ] as const;

    expect(result).toStrictEqual({
      answer: { kind: 'done', moved },
      state: {
        ...initial,
        avatars: [
          { id: 'ada', deleted: false, economy: 'trade', changeNumber: 1 },
          { id: 'bo', deleted: false, economy: 'trade', changeNumber: 1 },
        ],
        batches: [
          {
            feature: 'market',
            key: 'one',
            doneAtMs: 100,
            consents: expect.any(Array),
            moves: expect.any(String),
            moved,
          },
        ],
        items: [{ item: sword, owner: 'bo' }],
        balances: [
          { owner: 'bo', name: 'gold', amount: 90, grantID: 'first' },
          { owner: 'ada', name: 'gold', amount: 10, grantID: 'new' },
        ],
        holds: [{ ...hold, endedAtMs: 100 }],
      },
    });
  });

  test.each([
    { to: 'anyone' as const, amount: 9, itemID: 'sword' },
    { to: ['ada'], amount: 10, itemID: 'sword' },
    { to: 'anyone' as const, amount: 10, itemID: 'other' },
  ])('#decideBatch checks eligible buyers, price and item %j', (input) => {
    const to = input.to;
    const amount = input.amount;
    const itemID = input.itemID;
    const ada = { kind: 'avatar', avatarID: 'ada' } as const;

    const sword = {
      id: 'sword',
      base: 'steel',
      class: 'weapon',
      rarity: 'common',
      slots: 2,
      baseLines: [],
      affixes: [],
      madeFrom: [],
    };

    const initial = buildMockState({ items: [{ item: sword, owner: 'ada' }] });
    const gold = { name: 'gold', amount: 10 };
    const term = { kind: 'sell', to: ['bo'], for: gold } as const;
    const listing = { kind: 'hold', owner: ada, itemID: 'sword', holdID: 'listing', terms: [term] };
    const sale = { kind: 'sell', to: 'bo', holdID: 'listing', itemID: 'sword', price: gold };
    const submit = setupTest();

    expect(
      submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [
        { ...listing, terms: [{ ...term, to }] },
        { ...sale, itemID, price: { ...gold, amount } },
      ]).answer,
    ).toStrictEqual({ kind: 'refused', why: 'terms-differ' });
  });

  test('#decideBatch never substitutes a refund for payment', () => {
    const ada = { kind: 'avatar', avatarID: 'ada' } as const;
    const bo = { kind: 'avatar', avatarID: 'bo' } as const;

    const sword = {
      id: 'sword',
      base: 'steel',
      class: 'weapon',
      rarity: 'common',
      slots: 2,
      baseLines: [],
      affixes: [],
      madeFrom: [],
    };

    const initial = buildMockState({
      items: [{ item: sword, owner: 'ada' }],
      balances: [{ owner: 'bo', name: 'gold', amount: 100, grantID: 'first' }],
    });

    const gold = { name: 'gold', amount: 10 };
    const term = { kind: 'sell', to: ['bo'], for: gold } as const;
    const sale = { kind: 'sell', to: 'bo', holdID: 'listing', itemID: 'sword', price: gold };

    const hold = {
      owner: ada,
      itemID: 'sword',
      holdID: 'listing',
      terms: [term],
      feature: 'market',
      endedAtMs: null,
    };

    const listed = { ...initial, holds: [hold] };
    const submit = setupTest();
    const start = { ...listed, balances: [{ owner: 'ada', ...gold, grantID: 'old' }] };

    expect(
      submit({ nowMs: 100, expiresAtMs: 101, start }, [
        sale,
        { kind: 'give', from: ada, to: bo, goods: { items: [], counts: [gold] } },
      ]),
    ).toStrictEqual({ state: start, answer: { kind: 'refused', why: 'too-little' } });
  });

  test('#decideBatch leaves both sides intact after withdrawal', () => {
    const ada = { kind: 'avatar', avatarID: 'ada' } as const;

    const sword = {
      id: 'sword',
      base: 'steel',
      class: 'weapon',
      rarity: 'common',
      slots: 2,
      baseLines: [],
      affixes: [],
      madeFrom: [],
    };

    const initial = buildMockState({
      items: [{ item: sword, owner: 'ada' }],
      balances: [{ owner: 'bo', name: 'gold', amount: 100, grantID: 'first' }],
    });

    const gold = { name: 'gold', amount: 10 };
    const term = { kind: 'sell', to: ['bo'], for: gold } as const;
    const sale = { kind: 'sell', to: 'bo', holdID: 'listing', itemID: 'sword', price: gold };

    const hold = {
      owner: ada,
      itemID: 'sword',
      holdID: 'listing',
      terms: [term],
      feature: 'market',
      endedAtMs: null,
    };

    const listed = { ...initial, holds: [hold] };
    const submit = setupTest();

    const withdrawn = submit(
      { nowMs: 100, expiresAtMs: 101, start: listed },
      [{ kind: 'release', holdID: 'listing' }],
      {},
      { by: [] },
    ).state;

    expect(
      submit(
        { nowMs: 100, expiresAtMs: 101, start: withdrawn },
        [sale],
        {},
        { by: ['bo'], key: 'two' },
      ),
    ).toStrictEqual({
      state: withdrawn,
      answer: { kind: 'refused', why: 'hold-ended' },
    });
  });

  test('#decideBatch pays a deleted seller', () => {
    const ada = { kind: 'avatar', avatarID: 'ada' } as const;

    const sword = {
      id: 'sword',
      base: 'steel',
      class: 'weapon',
      rarity: 'common',
      slots: 2,
      baseLines: [],
      affixes: [],
      madeFrom: [],
    };

    const initial = buildMockState({
      items: [{ item: sword, owner: 'ada' }],
      balances: [{ owner: 'bo', name: 'gold', amount: 100, grantID: 'first' }],
    });

    const gold = { name: 'gold', amount: 10 };
    const term = { kind: 'sell', to: ['bo'], for: gold } as const;
    const sale = { kind: 'sell', to: 'bo', holdID: 'listing', itemID: 'sword', price: gold };

    const hold = {
      owner: ada,
      itemID: 'sword',
      holdID: 'listing',
      terms: [term],
      feature: 'market',
      endedAtMs: null,
    };

    const listed = { ...initial, holds: [hold] };
    const submit = setupTest();

    const result = submit(
      {
        nowMs: 100,
        expiresAtMs: 101,
        start: {
          ...listed,
          avatars: listed.avatars.map((row) => ({
            id: row.id,
            economy: row.economy,
            changeNumber: 0,
            deleted: row.id === 'ada',
          })),
        },
      },
      [sale],
    );

    const moved = [
      {
        kind: 'item',
        itemID: 'sword',
        from: { kind: 'avatar', avatarID: 'ada' },
        to: { kind: 'avatar', avatarID: 'bo' },
      },
      {
        kind: 'count',
        count: gold,
        from: { kind: 'avatar', avatarID: 'bo' },
        to: { kind: 'avatar', avatarID: 'ada' },
      },
    ] as const;

    expect(result).toStrictEqual({
      answer: { kind: 'done', moved },
      state: {
        ...initial,
        avatars: [
          { id: 'ada', deleted: true, economy: 'trade', changeNumber: 1 },
          { id: 'bo', deleted: false, economy: 'trade', changeNumber: 1 },
        ],
        batches: [
          {
            feature: 'market',
            key: 'one',
            doneAtMs: 100,
            consents: expect.any(Array),
            moves: expect.any(String),
            moved,
          },
        ],
        items: [{ item: sword, owner: 'bo' }],
        balances: [
          { owner: 'bo', name: 'gold', amount: 90, grantID: 'first' },
          { owner: 'ada', name: 'gold', amount: 10, grantID: 'new' },
        ],
        holds: [{ ...hold, endedAtMs: 100 }],
      },
    });
  });

  test('#decideBatch refuses to pay a seller with a non-trading price', () => {
    const ada = { kind: 'avatar', avatarID: 'ada' } as const;

    const sword = {
      id: 'sword',
      base: 'steel',
      class: 'weapon',
      rarity: 'common',
      slots: 2,
      baseLines: [],
      affixes: [],
      madeFrom: [],
    };

    const initial = buildMockState({
      items: [{ item: sword, owner: 'ada' }],
      balances: [{ owner: 'bo', name: 'gold', amount: 100, grantID: 'first' }],
    });

    const gold = { name: 'gold', amount: 10 };
    const term = { kind: 'sell', to: ['bo'], for: gold } as const;
    const sale = { kind: 'sell', to: 'bo', holdID: 'listing', itemID: 'sword', price: gold };

    const hold = {
      owner: ada,
      itemID: 'sword',
      holdID: 'listing',
      terms: [term],
      feature: 'market',
      endedAtMs: null,
    };

    const listed = { ...initial, holds: [hold] };
    const submit = setupTest();

    expect(
      submit({ nowMs: 100, expiresAtMs: 101, start: listed }, [sale], {
        content: [{ name: 'gold', title: 'Gold', trades: false, most: 100 }],
      }).answer,
    ).toStrictEqual({ kind: 'refused', why: 'cannot-trade' });
  });

  test('#decideBatch refuses a sale back to the seller', () => {
    const ada = { kind: 'avatar', avatarID: 'ada' } as const;

    const sword = {
      id: 'sword',
      base: 'steel',
      class: 'weapon',
      rarity: 'common',
      slots: 2,
      baseLines: [],
      affixes: [],
      madeFrom: [],
    };

    const initial = buildMockState({
      items: [{ item: sword, owner: 'ada' }],
      balances: [{ owner: 'bo', name: 'gold', amount: 100, grantID: 'first' }],
    });

    const gold = { name: 'gold', amount: 10 };
    const term = { kind: 'sell', to: ['bo'], for: gold } as const;
    const sale = { kind: 'sell', to: 'bo', holdID: 'listing', itemID: 'sword', price: gold };

    const hold = {
      owner: ada,
      itemID: 'sword',
      holdID: 'listing',
      terms: [term],
      feature: 'market',
      endedAtMs: null,
    };

    const listed = { ...initial, holds: [hold] };
    const submit = setupTest();

    expect(
      submit({ nowMs: 100, expiresAtMs: 101, start: listed }, [{ ...sale, to: 'ada' }]).answer,
    ).toStrictEqual({
      kind: 'refused',
      why: 'already-theirs',
    });
  });

  test.each(['ada', 'bo'])('#decideBatch refuses a two-party sale with only %s signing', (by) => {
    const ada = { kind: 'avatar', avatarID: 'ada' } as const;

    const sword = {
      id: 'sword',
      base: 'steel',
      class: 'weapon',
      rarity: 'common',
      slots: 2,
      baseLines: [],
      affixes: [],
      madeFrom: [],
    };

    const initial = buildMockState({ items: [{ item: sword, owner: 'ada' }] });
    const gold = { name: 'gold', amount: 10 };
    const term = { kind: 'sell', to: ['bo'], for: gold } as const;
    const listing = { kind: 'hold', owner: ada, itemID: 'sword', holdID: 'listing', terms: [term] };
    const sale = { kind: 'sell', to: 'bo', holdID: 'listing', itemID: 'sword', price: gold };
    const submit = setupTest();

    expect(
      submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [listing, sale], {}, { by: [by] })
        .answer,
    ).toStrictEqual({
      kind: 'refused',
      why: 'no-consent',
    });
  });

  test('#decideBatch refuses a sale one gold short without moving the sword', () => {
    const ada = { kind: 'avatar', avatarID: 'ada' } as const;

    const sword = {
      id: 'sword',
      base: 'steel',
      class: 'weapon',
      rarity: 'common',
      slots: 2,
      baseLines: [],
      affixes: [],
      madeFrom: [],
    };

    const initial = buildMockState({ items: [{ item: sword, owner: 'ada' }] });
    const gold = { name: 'gold', amount: 10 };
    const term = { kind: 'sell', to: ['bo'], for: gold } as const;
    const sale = { kind: 'sell', to: 'bo', holdID: 'listing', itemID: 'sword', price: gold };

    const hold = {
      owner: ada,
      itemID: 'sword',
      holdID: 'listing',
      terms: [term],
      feature: 'market',
      endedAtMs: null,
    };

    const listed = { ...initial, holds: [hold] };
    const submit = setupTest();

    const start = {
      ...listed,
      balances: [{ owner: 'bo', name: 'gold', amount: 9, grantID: 'old' }],
    };

    expect(submit({ nowMs: 100, expiresAtMs: 101, start }, [sale])).toStrictEqual({
      state: start,
      answer: { kind: 'refused', why: 'too-little' },
    });
  });
}
