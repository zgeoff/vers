import { buildMockContext } from './build-mock-context';
import { buildMockState } from './build-mock-state';
import type { Checks } from './register-ledger-cases';

export function registerBatches(suite: Checks) {
  const test = suite.test;
  const expect = suite.expect;
  const decideBatch = suite.decideBatch;
  const setupTest = suite.setupTest;

  test('#decideBatch refuses to mint an item ID that was ever used', () => {
    const sword = {
      id: 'sword',
      base: 'steel',
      class: 'weapon',
      rarity: 'common',
      baseLines: [],
      affixes: [],
      madeFrom: [],
    };

    const initial = buildMockState({ items: [{ item: sword, owner: 'ada' }] });
    const ports = buildMockContext({ nowMs: 100 });
    const before = structuredClone(initial);

    const result = decideBatch(
      initial,
      { ...ports, caller: { kind: 'play' } },
      { key: 'entry', moves: [{ kind: 'mint', to: 'bo', items: [sword], counts: [] }] },
    );

    expect(result).toStrictEqual({ state: before, answer: { kind: 'refused', why: 'id-used' } });
  });

  test.each([-100, 0, 1.5, 1_000_000_000_001])(
    '#decideBatch refuses an invalid amount of %s before checking consent',
    (amount) => {
      const bo = { kind: 'avatar', avatarID: 'bo' } as const;
      const initial = buildMockState();
      const ports = buildMockContext({ nowMs: 100 });

      const result = decideBatch(initial, ports, {
        key: 'burn',
        consents: [],
        moves: [
          { kind: 'burn', from: bo, goods: { items: [], counts: [{ name: 'gold', amount }] } },
        ],
      });

      expect(result).toStrictEqual({
        state: initial,
        answer: { kind: 'refused', why: 'malformed' },
      });
    },
  );

  test.each(['burn', 'give', 'hold', 'craft', 'sell'])(
    '#decideBatch requires live consent for %s',
    (kind) => {
      const ada = { kind: 'avatar', avatarID: 'ada' } as const;
      const bo = { kind: 'avatar', avatarID: 'bo' } as const;

      const sword = {
        id: 'sword',
        base: 'steel',
        class: 'weapon',
        rarity: 'common',
        baseLines: [],
        affixes: [],
        madeFrom: [],
      };

      const initial = buildMockState({ items: [{ item: sword, owner: 'ada' }] });
      const gold = { name: 'gold', amount: 10 };
      const goods = { items: ['sword'], counts: [] };
      const burn = { kind: 'burn', from: ada, goods };
      const gift = { kind: 'give', from: ada, to: bo, goods };
      const term = { kind: 'sell', to: ['bo'], for: gold } as const;

      const listing = {
        kind: 'hold',
        owner: ada,
        itemID: 'sword',
        holdID: 'listing',
        terms: [term],
      };

      const sale = { kind: 'sell', to: 'bo', holdID: 'listing', itemID: 'sword', price: gold };

      const craft = {
        kind: 'craft',
        itemID: 'sword',
        by: 'ada',
        craft: 'add',
        revision: 'current',
      };

      const submit = setupTest();
      const move = [burn, gift, craft, listing, sale].find((row) => row.kind === kind);

      expect(
        submit(
          { nowMs: 100, expiresAtMs: 101, start: initial },
          [move ?? null],
          {},
          { untilMs: 100 },
        ),
      ).toStrictEqual({
        state: initial,
        answer: { kind: 'refused', why: 'no-consent' },
      });
    },
  );

  test('#decideBatch refuses unknown fields inside terms', () => {
    const ada = { kind: 'avatar', avatarID: 'ada' } as const;

    const sword = {
      id: 'sword',
      base: 'steel',
      class: 'weapon',
      rarity: 'common',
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
        { ...listing, terms: [{ ...term, deadline: 1 }] },
      ]).answer,
    ).toStrictEqual({
      kind: 'refused',
      why: 'malformed',
    });
  });

  test.each([
    { kind: 'lend', holdID: 'a', to: 'bo' },
    { kind: 'mint', to: 'ada', items: [], counts: [] },
    { kind: 'release', holdID: '' },
    { kind: 'release', holdID: 'a', extra: true },
    { kind: 'craft', by: 'ada', itemID: 'sword', craft: 'add', revision: '' },
    { kind: 'sell', holdID: 'a', to: 'bo', itemID: 'sword', price: { name: 'gold', amount: 0 } },
  ])('#decideBatch rejects unsupported or malformed moves %j', (move) => {
    const initial = buildMockState();
    const ports = buildMockContext({ nowMs: 100 });

    expect(
      decideBatch(initial, ports, { key: 'batch', moves: [move], consents: [] }).answer,
    ).toStrictEqual({ kind: 'refused', why: 'malformed' });
  });

  test.each([0, 101])('#decideBatch rejects %s moves', (length) => {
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
      submit(
        { nowMs: 100, expiresAtMs: 101, start: initial },
        Array.from({ length }, () => pay),
      ).answer,
    ).toStrictEqual({
      kind: 'refused',
      why: 'malformed',
    });
  });

  test.each([
    { items: [], counts: [] },
    { items: ['sword', 'sword'], counts: [] },
    {
      items: [],
      counts: [
        { name: 'a', amount: 1 },
        { name: 'a', amount: 2 },
      ],
    },
    { items: [], counts: [{ name: 'gold', amount: 1, extra: true }] },
    { items: [], counts: [{ name: '', amount: 1 }] },
  ])('#decideBatch rejects malformed goods %j', (goods) => {
    const ada = { kind: 'avatar', avatarID: 'ada' } as const;
    const initial = buildMockState();
    const burn = { kind: 'burn', from: ada, goods };
    const submit = setupTest();

    expect(
      submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [{ ...burn }]).answer,
    ).toStrictEqual({
      kind: 'refused',
      why: 'malformed',
    });
  });

  test.each([0, 101])('#decideBatch refuses a buyer list of length %s', (length) => {
    const ada = { kind: 'avatar', avatarID: 'ada' } as const;
    const initial = buildMockState();
    const gold = { name: 'gold', amount: 10 };
    const term = { kind: 'sell', to: ['bo'], for: gold } as const;
    const listing = { kind: 'hold', owner: ada, itemID: 'sword', holdID: 'listing', terms: [term] };
    const submit = setupTest();

    expect(
      submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [
        { ...listing, terms: [{ ...term, to: Array.from({ length }, () => 'bo') }] },
      ]).answer,
    ).toStrictEqual({ kind: 'refused', why: 'malformed' });
  });

  test.each([0, 201])('#decideBatch refuses a faucet reason of length %s', (length) => {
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
      submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [
        { ...pay, from: { kind: 'faucet', reason: 'a'.repeat(length) } },
      ]).answer,
    ).toStrictEqual({ kind: 'refused', why: 'malformed' });
  });

  test.each(['burn', 'give', 'hold', 'craft', 'sell'])(
    '#decideBatch rejects a valid signature for another move on %s',
    (kind) => {
      const ada = { kind: 'avatar', avatarID: 'ada' } as const;
      const bo = { kind: 'avatar', avatarID: 'bo' } as const;

      const sword = {
        id: 'sword',
        base: 'steel',
        class: 'weapon',
        rarity: 'common',
        baseLines: [],
        affixes: [],
        madeFrom: [],
      };

      const initial = buildMockState({ items: [{ item: sword, owner: 'ada' }] });
      const gold = { name: 'gold', amount: 10 };
      const goods = { items: ['sword'], counts: [] };
      const burn = { kind: 'burn', from: ada, goods };
      const gift = { kind: 'give', from: ada, to: bo, goods };
      const term = { kind: 'sell', to: ['bo'], for: gold } as const;

      const listing = {
        kind: 'hold',
        owner: ada,
        itemID: 'sword',
        holdID: 'listing',
        terms: [term],
      };

      const sale = { kind: 'sell', to: 'bo', holdID: 'listing', itemID: 'sword', price: gold };

      const craft = {
        kind: 'craft',
        itemID: 'sword',
        by: 'ada',
        craft: 'add',
        revision: 'current',
      };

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
      const move = [burn, gift, listing, craft, sale].find((row) => row.kind === kind);

      expect(
        submit({ nowMs: 100, expiresAtMs: 101, start: listed }, [move ?? null], {
          signatures: [
            { signature: 'ada', text: 'other' },
            { signature: 'bo', text: 'other' },
          ],
        }).answer,
      ).toStrictEqual({ kind: 'refused', why: 'no-consent' });
    },
  );

  test.each([
    { signer: 'another account', accounts: [{ avatarID: 'ada', accountID: 'bo-account' }] },
    { signer: 'an avatar with no account', accounts: [] },
  ])('#decideBatch refuses a yes signed for %j', (row) => {
    const initial = {
      avatars: [{ id: 'ada', economy: 'trade', deleted: false, changeNumber: 0 }],
      items: [],
      balances: [{ owner: 'ada', name: 'gold', amount: 10, grantID: 'first' }],
      holds: [],
      batches: [],
      faucets: [],
    };

    const goods = { items: [], counts: [{ name: 'gold', amount: 1 }] };
    const burn = { kind: 'burn', from: { kind: 'avatar', avatarID: 'ada' }, goods };
    const submit = setupTest();
    const input = { nowMs: 100, expiresAtMs: 101, start: initial };

    expect(submit(input, [burn]).answer).toStrictEqual({
      kind: 'done',
      moved: [
        {
          kind: 'count',
          count: { name: 'gold', amount: 1 },
          from: { kind: 'avatar', avatarID: 'ada' },
          to: null,
        },
      ],
    });

    expect(submit(input, [burn], { accounts: row.accounts }).answer).toStrictEqual({
      kind: 'refused',
      why: 'no-consent',
    });
  });

  test('#decideBatch refuses an item from a faucet', () => {
    const ada = { kind: 'avatar', avatarID: 'ada' } as const;
    const bo = { kind: 'avatar', avatarID: 'bo' } as const;

    const sword = {
      id: 'sword',
      base: 'steel',
      class: 'weapon',
      rarity: 'common',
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

    expect(
      submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [{ ...pay, goods: gift.goods }])
        .answer,
    ).toStrictEqual({
      kind: 'refused',
      why: 'malformed',
    });
  });

  test('#decideBatch refuses eleven terms', () => {
    const ada = { kind: 'avatar', avatarID: 'ada' } as const;

    const sword = {
      id: 'sword',
      base: 'steel',
      class: 'weapon',
      rarity: 'common',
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
        { ...listing, terms: Array.from({ length: 11 }, () => term) },
      ]).answer,
    ).toStrictEqual({ kind: 'refused', why: 'malformed' });
  });

  test('#decideBatch refuses purse parties', () => {
    const ada = { kind: 'avatar', avatarID: 'ada' } as const;
    const bo = { kind: 'avatar', avatarID: 'bo' } as const;

    const sword = {
      id: 'sword',
      base: 'steel',
      class: 'weapon',
      rarity: 'common',
      baseLines: [],
      affixes: [],
      madeFrom: [],
    };

    const initial = buildMockState({ items: [{ item: sword, owner: 'ada' }] });
    const goods = { items: ['sword'], counts: [] };
    const gift = { kind: 'give', from: ada, to: bo, goods };
    const submit = setupTest();

    expect(
      submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [
        { ...gift, to: { kind: 'purse', economy: 'trade', id: 'guild' } },
      ]).answer,
    ).toStrictEqual({ kind: 'refused', why: 'malformed' });
  });

  test('#decideBatch rejects play batches carrying feature moves', () => {
    const ada = { kind: 'avatar', avatarID: 'ada' } as const;
    const initial = buildMockState();
    const ports = buildMockContext({ nowMs: 100 });
    const goods = { items: ['sword'], counts: [] };
    const burn = { kind: 'burn', from: ada, goods };

    expect(
      decideBatch(initial, { ...ports, caller: { kind: 'play' } }, { key: 'mint', moves: [burn] })
        .answer,
    ).toStrictEqual({ kind: 'refused', why: 'malformed' });
  });

  test('#decideBatch refuses ignored fields on the terms array before consent', () => {
    const ada = { kind: 'avatar', avatarID: 'ada' } as const;
    const initial = buildMockState();
    const ports = buildMockContext({ nowMs: 100 });
    const gold = { name: 'gold', amount: 10 };
    const term = { kind: 'sell', to: ['bo'], for: gold } as const;
    const listing = { kind: 'hold', owner: ada, itemID: 'sword', holdID: 'listing', terms: [term] };
    const terms = Object.assign([term], { deadline: 1 });

    expect(
      decideBatch(initial, ports, {
        key: 'hold',
        moves: [{ ...listing, terms }],
        consents: [],
      }),
    ).toStrictEqual({ state: initial, answer: { kind: 'refused', why: 'malformed' } });
  });
}
