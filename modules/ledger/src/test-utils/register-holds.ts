import { buildMockState } from './build-mock-state';
import type { Checks } from './register-ledger-cases';

export function registerHolds(suite: Checks) {
  const test = suite.test;
  const expect = suite.expect;
  const setupTest = suite.setupTest;

  test('#decideBatch refuses a hold ID that ended', () => {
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
      submit({ nowMs: 100, expiresAtMs: 101, start: listed }, [
        { kind: 'release', holdID: 'listing' },
        listing,
      ]).answer,
    ).toStrictEqual({
      kind: 'refused',
      why: 'id-used',
    });
  });

  test('#decideBatch sells nothing from restored terms', () => {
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

    expect(
      submit(
        { nowMs: 100, expiresAtMs: 101, start: { ...listed, holds: [{ ...hold, terms: [] }] } },
        [sale],
      ).answer,
    ).toStrictEqual({
      kind: 'refused',
      why: 'terms-differ',
    });
  });

  test('#decideBatch hides another feature’s holds', () => {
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

    const market = {
      kind: 'feature',
      name: 'market',
      limits: [{ name: 'gold', amount: 100 }],
      retired: false,
    } as const;

    const gold = { name: 'gold', amount: 10 };
    const term = { kind: 'sell', to: ['bo'], for: gold } as const;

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
      submit(
        { nowMs: 100, expiresAtMs: 101, start: listed },
        [{ kind: 'release', holdID: 'listing' }],
        {
          caller: { ...market, name: 'ledger-fixture' },
        },
      ).answer,
    ).toStrictEqual({ kind: 'refused', why: 'no-such-hold' });
  });

  test('#decideBatch releases retired holds without consent', () => {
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

    const market = {
      kind: 'feature',
      name: 'market',
      limits: [{ name: 'gold', amount: 100 }],
      retired: false,
    } as const;

    const gold = { name: 'gold', amount: 10 };
    const term = { kind: 'sell', to: ['bo'], for: gold } as const;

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
      [{ kind: 'release', holdID: 'listing' }],
      { caller: { ...market, retired: true } },
      { by: [] },
    );

    const moved = [{ kind: 'released', itemID: 'sword', holdID: 'listing' }] as const;

    expect(result).toStrictEqual({
      answer: { kind: 'done', moved },
      state: {
        ...initial,
        avatars: [
          { id: 'ada', deleted: false, economy: 'trade', changeNumber: 1 },
          { id: 'bo', deleted: false, economy: 'trade', changeNumber: 0 },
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
        holds: [{ ...hold, endedAtMs: 100 }],
      },
    });
  });

  test('#decideBatch refuses retired payments', () => {
    const ada = { kind: 'avatar', avatarID: 'ada' } as const;
    const initial = buildMockState();

    const market = {
      kind: 'feature',
      name: 'market',
      limits: [{ name: 'gold', amount: 100 }],
      retired: false,
    } as const;

    const gold = { name: 'gold', amount: 10 };

    const pay = {
      kind: 'give',
      from: { kind: 'faucet', reason: 'sale' },
      to: ada,
      goods: { items: [], counts: [gold] },
    };

    const submit = setupTest();

    expect(
      submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [pay], {
        caller: { ...market, retired: true },
      }).answer,
    ).toStrictEqual({ kind: 'refused', why: 'malformed' });
  });

  test('#decideBatch refuses a term for an unknown buyer', () => {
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
    const submit = setupTest();

    expect(
      submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [
        { ...listing, terms: [{ ...term, to: ['missing'] }] },
      ]).answer,
    ).toStrictEqual({
      kind: 'refused',
      why: 'no-such-party',
    });
  });

  test('#decideBatch rejects a new hold priced in marks', () => {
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
    const submit = setupTest();

    expect(
      submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [
        {
          ...listing,
          terms: [{ kind: 'sell', to: 'anyone' as const, for: { name: 'mark', amount: 1 } }],
        },
      ]).answer,
    ).toStrictEqual({ kind: 'refused', why: 'cannot-trade' });
  });

  test('#decideBatch refuses a named buyer from another economy', () => {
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
    const submit = setupTest();

    const avatars = [
      ...initial.avatars,
      { id: 'solo', deleted: false, economy: 'own:solo', changeNumber: 0 },
    ];

    expect(
      submit(
        {
          nowMs: 100,
          expiresAtMs: 101,
          start: {
            ...initial,
            avatars,
          },
        },
        [{ ...listing, terms: [{ ...term, to: ['solo'] }] }],
      ).answer,
    ).toStrictEqual({ kind: 'refused', why: 'other-economy' });
  });

  test('#decideBatch refuses an outsider even on an unrestricted listing', () => {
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
    const listing = { kind: 'hold', owner: ada, itemID: 'sword', holdID: 'listing', terms: [term] };
    const sale = { kind: 'sell', to: 'bo', holdID: 'listing', itemID: 'sword', price: gold };
    const submit = setupTest();

    const avatars = [
      ...initial.avatars,
      { id: 'solo', deleted: false, economy: 'own:solo', changeNumber: 0 },
    ];

    expect(
      submit(
        { nowMs: 100, expiresAtMs: 101, start: { ...initial, avatars } },
        [
          { ...listing, terms: [{ ...term, to: 'anyone' as const }] },
          { ...sale, to: 'solo' },
        ],
        {},
        { by: ['ada', 'solo'] },
      ).answer,
    ).toStrictEqual({ kind: 'refused', why: 'other-economy' });
  });

  test('#decideBatch checks the price name even at the right amount', () => {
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
      submit({ nowMs: 100, expiresAtMs: 101, start: listed }, [
        { ...sale, price: { name: 'mark', amount: 10 } },
      ]).answer,
    ).toStrictEqual({
      kind: 'refused',
      why: 'terms-differ',
    });
  });

  test('#decideBatch sells to anyone in the economy', () => {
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
    const offer = { kind: 'hold', owner: ada, itemID: 'sword', holdID: 'listing', terms: [term] };
    const sale = { kind: 'sell', to: 'bo', holdID: 'listing', itemID: 'sword', price: gold };
    const submit = setupTest();
    const listing = { ...offer, terms: [{ ...term, to: 'anyone' as const }] };
    const result = submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [listing, sale]);

    const moved = [
      { kind: 'held', itemID: 'sword', holdID: 'listing' },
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
        holds: [
          {
            owner: ada,
            feature: 'market',
            itemID: 'sword',
            holdID: 'listing',
            terms: listing.terms,
            endedAtMs: 100,
          },
        ],
      },
    });
  });
}
