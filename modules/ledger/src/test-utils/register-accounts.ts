import { buildMockContext } from './build-mock-context';
import { buildMockState } from './build-mock-state';
import type { Checks } from './register-ledger-cases';

export function registerAccounts(suite: Checks) {
  const test = suite.test;
  const expect = suite.expect;
  const decideBatch = suite.decideBatch;
  const setupTest = suite.setupTest;

  test('#decideBatch advances each changed account once per batch', () => {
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
    const goods = { items: ['sword'], counts: [] };
    const burn = { kind: 'burn', from: ada, goods };

    const pay = {
      kind: 'give',
      from: { kind: 'faucet', reason: 'sale' },
      to: ada,
      goods: { items: [], counts: [gold] },
    };

    const submit = setupTest();
    const result = submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [pay, burn]);

    const moved = [
      {
        kind: 'count',
        count: { name: 'gold', amount: 10 },
        from: null,
        to: { kind: 'avatar', avatarID: 'ada' },
      },
      { kind: 'item', itemID: 'sword', from: { kind: 'avatar', avatarID: 'ada' }, to: null },
    ] as const;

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
        balances: [{ owner: 'ada', name: 'gold', amount: 10, grantID: 'new' }],
        faucets: [{ feature: 'market', day: 0, name: 'gold', amount: 10 }],
        items: [{ item: sword, owner: null }],
      },
    });
  });

  test('#decideBatch permits empty drops', () => {
    const initial = buildMockState();
    const ports = buildMockContext({ nowMs: 100 });

    const result = decideBatch(
      initial,
      { ...ports, caller: { kind: 'play' } },
      { key: 'mint', moves: [{ kind: 'mint', to: 'ada', items: [], counts: [] }] },
    );

    const moved = [] as const;

    expect(result).toStrictEqual({
      answer: { kind: 'done', moved },
      state: {
        ...initial,
        avatars: [
          { id: 'ada', deleted: false, economy: 'trade', changeNumber: 0 },
          { id: 'bo', deleted: false, economy: 'trade', changeNumber: 0 },
        ],
        batches: [
          {
            feature: null,
            key: 'mint',
            doneAtMs: 100,
            consents: expect.any(Array),
            moves: expect.any(String),
            moved,
          },
        ],
      },
    });
  });

  test('#decideBatch keeps account versions when positive balances round trip', () => {
    const ada = { kind: 'avatar', avatarID: 'ada' } as const;
    const bo = { kind: 'avatar', avatarID: 'bo' } as const;
    const initial = buildMockState();
    const gold = { name: 'gold', amount: 10 };
    const goods = { items: ['sword'], counts: [] };
    const transfer = { kind: 'give', from: ada, to: bo, goods };

    const pay = {
      kind: 'give',
      from: { kind: 'faucet', reason: 'sale' },
      to: ada,
      goods: { items: [], counts: [gold] },
    };

    const submit = setupTest();

    const state = {
      ...initial,
      balances: ['ada', 'bo'].map((owner) => ({ owner, name: 'gold', amount: 20, grantID: owner })),
    };

    const gift = { ...transfer, goods: pay.goods };

    const result = submit({ nowMs: 100, expiresAtMs: 101, start: state }, [
      gift,
      { ...gift, from: bo, to: ada },
    ]);

    const moved = [
      { kind: 'count', count: gold, from: ada, to: bo },
      { kind: 'count', count: gold, from: bo, to: ada },
    ] as const;

    expect(result).toStrictEqual({
      answer: { kind: 'done', moved },
      state: {
        ...state,
        avatars: [
          { id: 'ada', deleted: false, economy: 'trade', changeNumber: 0 },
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
      },
    });
  });

  test('#decideBatch keeps account versions after a hold and release', () => {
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

    const result = submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [
      listing,
      { kind: 'release', holdID: 'listing' },
    ]);

    const moved = [
      { kind: 'held', itemID: 'sword', holdID: 'listing' },
      { kind: 'released', itemID: 'sword', holdID: 'listing' },
    ] as const;

    expect(result).toStrictEqual({
      answer: { kind: 'done', moved },
      state: {
        ...initial,
        avatars: [
          { id: 'ada', deleted: false, economy: 'trade', changeNumber: 0 },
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
        holds: [
          {
            owner: ada,
            feature: 'market',
            itemID: 'sword',
            holdID: 'listing',
            terms: [term],
            endedAtMs: 100,
          },
        ],
      },
    });
  });

  test('#decideBatch increments for equal amounts with a new grant', () => {
    const ada = { kind: 'avatar', avatarID: 'ada' } as const;
    const initial = buildMockState();
    const gold = { name: 'gold', amount: 10 };
    const goods = { items: ['sword'], counts: [] };
    const burn = { kind: 'burn', from: ada, goods };

    const pay = {
      kind: 'give',
      from: { kind: 'faucet', reason: 'sale' },
      to: ada,
      goods: { items: [], counts: [gold] },
    };

    const submit = setupTest();
    const state = { ...initial, balances: [{ owner: 'ada', ...gold, grantID: 'old' }] };

    const result = submit({ nowMs: 100, expiresAtMs: 101, start: state }, [
      { ...burn, goods: pay.goods },
      pay,
    ]);

    const moved = [
      { kind: 'count', count: gold, from: ada, to: null },
      {
        kind: 'count',
        count: { name: 'gold', amount: 10 },
        from: null,
        to: { kind: 'avatar', avatarID: 'ada' },
      },
    ] as const;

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
        balances: [{ owner: 'ada', name: 'gold', amount: 10, grantID: 'new' }],
        faucets: [{ feature: 'market', day: 0, name: 'gold', amount: 10 }],
      },
    });
  });

  test('#decideBatch records an empty play batch', () => {
    const initial = buildMockState();
    const ports = buildMockContext({ nowMs: 100 });

    expect(
      decideBatch(initial, { ...ports, caller: { kind: 'play' } }, { key: 'entry', moves: [] }),
    ).toStrictEqual({
      answer: { kind: 'done', moved: [] },
      state: {
        ...initial,
        batches: [
          { feature: null, key: 'entry', moves: '[]', consents: [], moved: [], doneAtMs: 100 },
        ],
      },
    });
  });

  test.each([
    { baseLines: [{ stat: 'invalid-stat', amount: 1000 }] },
    {
      affixes: [
        { affix: 'healthy', group: 'life', roll: 0, line: { stat: 'invalid-stat', amount: 1000 } },
      ],
    },
  ])('#decideBatch refuses unknown stats in %j', (fields) => {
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

    const initial = buildMockState();
    const ports = buildMockContext({ nowMs: 100 });
    const item = { ...sword, id: 'shield', ...fields };

    const context = {
      ...ports,
      caller: { kind: 'play' } as const,
      statNames: ['fight/life'] as const,
    };

    expect(
      decideBatch(initial, context, {
        key: 'entry',
        moves: [{ kind: 'mint', to: 'ada', items: [item], counts: [] }],
      }),
    ).toStrictEqual({ state: initial, answer: { kind: 'refused', why: 'malformed' } });
  });

  test('#decideBatch accepts the resolved stat from the rules', () => {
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

    const initial = buildMockState();
    const ports = buildMockContext({ nowMs: 100 });

    const item = {
      ...sword,
      id: 'shield',
      baseLines: [{ stat: 'fight/life' as const, amount: 1000 }],
    };

    const context = {
      ...ports,
      caller: { kind: 'play' } as const,
      statNames: ['fight/life'] as const,
    };

    const result = decideBatch(initial, context, {
      key: 'entry',
      moves: [{ kind: 'mint', to: 'ada', items: [item], counts: [] }],
    });

    const moved = [{ kind: 'item', itemID: 'shield', from: null, to: ada }] as const;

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
            feature: null,
            key: 'entry',
            doneAtMs: 100,
            consents: expect.any(Array),
            moves: expect.any(String),
            moved,
          },
        ],
        items: [{ item, owner: 'ada' }],
      },
    });
  });
}
