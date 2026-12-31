import { buildMockState } from './build-mock-state';
import type { Checks } from './register-ledger-cases';

export function registerLimits(suite: Checks) {
  const test = suite.test;
  const expect = suite.expect;
  const setupTest = suite.setupTest;

  test('#decideBatch restores the full daily limit at midnight UTC', () => {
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

    const start = {
      ...initial,
      faucets: [{ feature: 'market', day: 0, name: 'gold', amount: 100 }],
    };

    const result = submit(
      { nowMs: 100, expiresAtMs: 101, start },
      [pay],
      { nowMs: 86_400_000 },
      { by: [] },
    );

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
            doneAtMs: 86_400_000,
            consents: expect.any(Array),
            moves: expect.any(String),
            moved,
          },
        ],
        balances: [{ owner: 'ada', name: 'gold', amount: 10, grantID: 'new' }],
        faucets: [...start.faucets, { feature: 'market', day: 1, name: 'gold', amount: 10 }],
      },
    });
  });

  test('#decideBatch refuses a changed amount under a completed key', () => {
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
    const paid = submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [pay]).state;

    expect(
      submit({ nowMs: 100, expiresAtMs: 101, start: paid }, [
        { ...pay, goods: { items: [], counts: [{ ...gold, amount: 20 }] } },
      ]).answer,
    ).toStrictEqual({ kind: 'refused', why: 'key-used' });
  });

  test('#decideBatch replays before checking expiry', () => {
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
    const goods = { items: ['sword'], counts: [] };
    const burn = { kind: 'burn', from: ada, goods };
    const submit = setupTest();
    const result = submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [burn]);

    expect(
      submit(
        { nowMs: 100, expiresAtMs: 101, start: result.state },
        [burn],
        { nowMs: 200 },
        { by: [] },
      ),
    ).toStrictEqual(result);
  });

  test('#decideBatch keeps the feature limit across different avatars', () => {
    const ada = { kind: 'avatar', avatarID: 'ada' } as const;
    const bo = { kind: 'avatar', avatarID: 'bo' } as const;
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
    const caller = { ...market, limits: [gold] };
    const start = { ...initial, balances: [] };

    expect(
      submit({ nowMs: 100, expiresAtMs: 101, start }, [pay, { ...pay, to: bo }], { caller }),
    ).toStrictEqual({
      state: start,
      answer: { kind: 'refused', why: 'over-daily-limit' },
    });
  });

  test('#decideBatch charges the exact daily limit once', () => {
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

    const result = submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [pay], {
      caller: { ...market, limits: [gold] },
    });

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

  test('#decideBatch limits the faucet even when balances have room', () => {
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
        caller: { ...market, limits: [] },
      }).answer,
    ).toStrictEqual({ kind: 'refused', why: 'over-daily-limit' });
  });

  test('#decideBatch separates completed keys by caller', () => {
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
    const paid = submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [pay]).state;

    const result = submit({ nowMs: 100, expiresAtMs: 101, start: paid }, [pay], {
      caller: { ...market, name: 'ledger-fixture' },
    });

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
          { id: 'ada', deleted: false, economy: 'trade', changeNumber: 2 },
          { id: 'bo', deleted: false, economy: 'trade', changeNumber: 0 },
        ],
        batches: [
          ...paid.batches,
          {
            feature: 'ledger-fixture',
            key: 'one',
            doneAtMs: 100,
            consents: expect.any(Array),
            moves: expect.any(String),
            moved,
          },
        ],
        balances: [{ owner: 'ada', name: 'gold', amount: 20, grantID: 'new' }],
        faucets: [...paid.faucets, { feature: 'ledger-fixture', day: 0, name: 'gold', amount: 10 }],
      },
    });
  });

  test('#decideBatch checks allowance before requiring grants', () => {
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
        caller: { ...market, limits: [] },
        grants: [],
      }),
    ).toStrictEqual({ state: initial, answer: { kind: 'refused', why: 'over-daily-limit' } });
  });

  test('#decideBatch checks every move before requiring grants', () => {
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

    expect(
      submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [pay, burn, burn], { grants: [] }),
    ).toStrictEqual({
      state: initial,
      answer: { kind: 'refused', why: 'not-yours' },
    });
  });
}
