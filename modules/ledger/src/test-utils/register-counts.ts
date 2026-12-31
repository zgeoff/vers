import { buildMockContext } from './build-mock-context';
import { buildMockState } from './build-mock-state';
import type { Checks } from './register-ledger-cases';

export function registerCounts(suite: Checks) {
  const test = suite.test;
  const expect = suite.expect;
  const decideBatch = suite.decideBatch;
  const setupTest = suite.setupTest;

  test.each([
    { deleted: true, economy: 'trade', why: 'no-such-party' },
    { deleted: false, economy: 'own:bo', why: 'other-economy' },
  ])('#decideBatch rolls back a gift on %s', (input) => {
    const deleted = input.deleted;
    const economy = input.economy;
    const why = input.why;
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

    const initial = buildMockState({ items: [{ item: sword, owner: 'ada' }] });
    const gold = { name: 'gold', amount: 10 };
    const goods = { items: ['sword'], counts: [] };
    const gift = { kind: 'give', from: ada, to: bo, goods };

    const pay = {
      kind: 'give',
      from: { kind: 'faucet', reason: 'sale' },
      to: ada,
      goods: { items: [], counts: [gold] },
    };

    const submit = setupTest();

    const start = {
      ...initial,
      avatars: initial.avatars.map((row) =>
        row.id === 'bo' ? { id: row.id, changeNumber: 0, deleted, economy } : row,
      ),
    };

    expect(submit({ nowMs: 100, expiresAtMs: 101, start }, [pay, gift])).toStrictEqual({
      state: start,
      answer: { kind: 'refused', why },
    });
  });

  test('#decideBatch refuses gifts to oneself', () => {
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

    const initial = buildMockState({ items: [{ item: sword, owner: 'ada' }] });
    const goods = { items: ['sword'], counts: [] };
    const gift = { kind: 'give', from: ada, to: bo, goods };
    const submit = setupTest();

    expect(
      submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [{ ...gift, to: ada }]).answer,
    ).toStrictEqual({
      kind: 'refused',
      why: 'already-theirs',
    });
  });

  test('#decideBatch refuses to trade a mark', () => {
    const ada = { kind: 'avatar', avatarID: 'ada' } as const;
    const bo = { kind: 'avatar', avatarID: 'bo' } as const;
    const initial = buildMockState();
    const goods = { items: ['sword'], counts: [] };
    const gift = { kind: 'give', from: ada, to: bo, goods };
    const submit = setupTest();

    expect(
      submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [
        { ...gift, goods: { items: [], counts: [{ name: 'mark', amount: 1 }] } },
      ]).answer,
    ).toStrictEqual({ kind: 'refused', why: 'cannot-trade' });
  });

  test('#decideBatch refuses a gift over the most and moves nothing', () => {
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
    const goods = { items: ['sword'], counts: [] };
    const gift = { kind: 'give', from: ada, to: bo, goods };

    const pay = {
      kind: 'give',
      from: { kind: 'faucet', reason: 'sale' },
      to: ada,
      goods: { items: [], counts: [gold] },
    };

    const submit = setupTest();

    expect(
      submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [
        pay,
        { ...gift, goods: { items: ['sword'], counts: [gold] } },
      ]),
    ).toStrictEqual({
      state: initial,
      answer: { kind: 'refused', why: 'too-much' },
    });
  });

  test('#decideBatch renews the grant after leaving zero mid batch', () => {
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

    const result = submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [
      pay,
      { ...burn, goods: pay.goods },
      pay,
    ]);

    const moved = [
      {
        kind: 'count',
        count: { name: 'gold', amount: 10 },
        from: null,
        to: { kind: 'avatar', avatarID: 'ada' },
      },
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
        balances: [{ owner: 'ada', name: 'gold', amount: 10, grantID: 'next' }],
        faucets: [{ feature: 'market', day: 0, name: 'gold', amount: 20 }],
      },
    });
  });

  test('#decideBatch clips mints to the most and omits removed counts', () => {
    const ada = { kind: 'avatar', avatarID: 'ada' } as const;
    const initial = buildMockState();
    const ports = buildMockContext({ nowMs: 100 });

    const result = decideBatch(
      { ...initial, balances: [{ owner: 'ada', name: 'gold', amount: 99, grantID: 'old' }] },
      { ...ports, caller: { kind: 'play' } },
      {
        key: 'entry',
        moves: [
          {
            kind: 'mint',
            to: 'ada',
            items: [],
            counts: [
              { name: 'gold', amount: 10 },
              { name: 'removed', amount: 1 },
            ],
          },
        ],
      },
    );

    const moved = [
      { kind: 'count', count: { name: 'gold', amount: 1 }, from: null, to: ada },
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
            feature: null,
            key: 'entry',
            doneAtMs: 100,
            consents: expect.any(Array),
            moves: expect.any(String),
            moved,
          },
        ],
        balances: [{ owner: 'ada', name: 'gold', amount: 100, grantID: 'old' }],
      },
    });
  });

  test('#decideBatch keeps the grant while positive', () => {
    const ada = { kind: 'avatar', avatarID: 'ada' } as const;
    const initial = buildMockState();
    const gold = { name: 'gold', amount: 10 };

    const pay = {
      kind: 'give',
      from: { kind: 'faucet', reason: 'sale' },
      to: ada,
      goods: { items: [], counts: [gold] },
    };

    const submit = setupTest();
    const result = submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [pay, pay]);

    const moved = [
      {
        kind: 'count',
        count: { name: 'gold', amount: 10 },
        from: null,
        to: { kind: 'avatar', avatarID: 'ada' },
      },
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
        balances: [{ owner: 'ada', name: 'gold', amount: 20, grantID: 'new' }],
        faucets: [{ feature: 'market', day: 0, name: 'gold', amount: 20 }],
      },
    });
  });

  test('#decideBatch allows burning removed things', () => {
    const ada = { kind: 'avatar', avatarID: 'ada' } as const;
    const bo = { kind: 'avatar', avatarID: 'bo' } as const;

    const initial = buildMockState({
      balances: [{ owner: 'bo', name: 'gold', amount: 100, grantID: 'first' }],
    });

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

    const result = submit(
      { nowMs: 100, expiresAtMs: 101, start: initial },
      [{ ...burn, from: bo, goods: pay.goods }],
      {
        content: [],
      },
    );

    const moved = [{ kind: 'count', count: gold, from: bo, to: null }] as const;

    expect(result).toStrictEqual({
      answer: { kind: 'done', moved },
      state: {
        ...initial,
        avatars: [
          { id: 'ada', deleted: false, economy: 'trade', changeNumber: 0 },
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
        balances: [{ owner: 'bo', name: 'gold', amount: 90, grantID: 'first' }],
      },
    });
  });

  test('#decideBatch refuses a new grant of a removed thing', () => {
    const ada = { kind: 'avatar', avatarID: 'ada' } as const;
    const initial = buildMockState();
    const gold = { name: 'gold', amount: 10 };

    const pay = {
      kind: 'give',
      from: { kind: 'faucet', reason: 'sale' },
      to: ada,
      goods: { items: [], counts: [gold] },
    };

    const submit = setupTest();

    expect(
      submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [pay], { content: [] }).answer,
    ).toStrictEqual({
      kind: 'refused',
      why: 'no-such-thing',
    });
  });

  test('#decideBatch leaves a balance above a lowered cap intact', () => {
    const initial = buildMockState({
      balances: [{ owner: 'bo', name: 'gold', amount: 100, grantID: 'first' }],
    });

    const ports = buildMockContext({ nowMs: 100 });
    const gold = { name: 'gold', amount: 10 };

    const context = {
      ...ports,
      content: [{ name: 'gold', most: 1, trades: true, title: 'Gold' }],
      caller: { kind: 'play' } as const,
    };

    const result = decideBatch(initial, context, {
      key: 'mint',
      moves: [{ kind: 'mint', to: 'bo', items: [], counts: [gold] }],
    });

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

  test('#decideBatch refreshes an existing zero row on credit', () => {
    const ada = { kind: 'avatar', avatarID: 'ada' } as const;
    const initial = buildMockState();
    const gold = { name: 'gold', amount: 10 };

    const pay = {
      kind: 'give',
      from: { kind: 'faucet', reason: 'sale' },
      to: ada,
      goods: { items: [], counts: [gold] },
    };

    const submit = setupTest();

    const state = {
      ...initial,
      balances: [{ owner: 'ada', name: 'gold', amount: 0, grantID: 'spent' }],
    };

    const result = submit({ nowMs: 100, expiresAtMs: 101, start: state }, [pay]);

    const moved = [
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

  test('#decideBatch removes the spent balance when its last gold burns', () => {
    const ada = { kind: 'avatar', avatarID: 'ada' } as const;
    const gold = { name: 'gold', amount: 10 };
    const initial = buildMockState({ balances: [{ owner: 'ada', ...gold, grantID: 'old' }] });
    const submit = setupTest();

    const result = submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [
      { kind: 'burn', from: ada, goods: { items: [], counts: [gold] } },
    ]);

    const moved = [{ kind: 'count', count: gold, from: ada, to: null }] as const;

    expect(result).toStrictEqual({
      answer: { kind: 'done', moved },
      state: {
        ...initial,
        balances: [],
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
      },
    });
  });
}
