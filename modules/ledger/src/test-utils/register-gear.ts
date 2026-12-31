import { buildMockContext } from './build-mock-context';
import { buildMockState } from './build-mock-state';
import type { Checks } from './register-ledger-cases';

export function registerGear(suite: Checks) {
  const test = suite.test;
  const expect = suite.expect;
  const decideBatch = suite.decideBatch;
  const collectGear = suite.readGear;
  const findRight = suite.readRight;
  const setupTest = suite.setupTest;

  test.each(['burn', 'give', 'craft', 'hold'])('#decideBatch refuses %s of held gear', (kind) => {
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
    const burn = { kind: 'burn', from: ada, goods };
    const gift = { kind: 'give', from: ada, to: bo, goods };
    const term = { kind: 'sell', to: ['bo'], for: gold } as const;
    const listing = { kind: 'hold', owner: ada, itemID: 'sword', holdID: 'listing', terms: [term] };
    const craft = { kind: 'craft', itemID: 'sword', by: 'ada', craft: 'add', revision: 'current' };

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

    const move = [burn, gift, craft, { ...listing, holdID: 'other' }].find(
      (row) => row.kind === kind,
    );

    expect(submit({ nowMs: 100, expiresAtMs: 101, start: listed }, [move ?? null])).toStrictEqual({
      state: listed,
      answer: { kind: 'refused', why: 'held' },
    });
  });

  test.each(['burn', 'give', 'hold', 'craft'])('#decideBatch waits for worn gear on %s', (kind) => {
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
    const burn = { kind: 'burn', from: ada, goods };
    const gift = { kind: 'give', from: ada, to: bo, goods };
    const term = { kind: 'sell', to: ['bo'], for: gold } as const;
    const listing = { kind: 'hold', owner: ada, itemID: 'sword', holdID: 'listing', terms: [term] };
    const craft = { kind: 'craft', itemID: 'sword', by: 'ada', craft: 'add', revision: 'current' };
    const submit = setupTest();
    const move = [burn, gift, craft, listing].find((row) => row.kind === kind);

    expect(
      submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [move ?? null], {
        inUse: [{ itemID: 'sword', untilMs: 200 }],
        crafts: [
          {
            index: 0,
            result: { kind: 'made', item: { ...sword, id: 'new', madeFrom: ['sword'] } },
          },
        ],
      }),
    ).toStrictEqual({ state: initial, answer: { kind: 'in-use', untilMs: 200 } });
  });

  test('#collectGear lists held items for their owner', () => {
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

    const hold = {
      owner: ada,
      itemID: 'sword',
      holdID: 'listing',
      terms: [term],
      feature: 'market',
      endedAtMs: null,
    };

    const listed = { ...initial, holds: [hold] };

    expect(collectGear(listed, 'ada', null)).toStrictEqual([
      { kind: 'held', item: sword, feature: 'market', holdID: 'listing', lentTo: null },
    ]);
  });

  test.each(['ada', 'bo'])('#findRight gives %s no right to held gear', (owner) => {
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

    const hold = {
      owner: ada,
      itemID: 'sword',
      holdID: 'listing',
      terms: [term],
      feature: 'market',
      endedAtMs: null,
    };

    const listed = { ...initial, holds: [hold] };

    expect(findRight(listed, owner, 'sword')).toBeNull();
  });

  test('#findRight allows wearing free gear', () => {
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

    expect(findRight(initial, 'ada', 'sword')).toStrictEqual({
      item: sword,
      lentBy: null,
    });
  });

  test('#findRight denies wearing another owner’s gear', () => {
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

    expect(findRight(initial, 'bo', 'sword')).toBeNull();
  });

  test('#decideBatch never reuses burnt item IDs', () => {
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
    const state = { ...initial, items: [{ item: sword, owner: null }] };

    expect(
      decideBatch(
        state,
        { ...ports, caller: { kind: 'play' } },
        { key: 'mint', moves: [{ kind: 'mint', to: 'ada', items: [sword], counts: [] }] },
      ).answer,
    ).toStrictEqual({ kind: 'refused', why: 'id-used' });
  });

  test('#decideBatch ignores spent item use at the deadline', () => {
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

    const result = submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [burn], {
      inUse: [{ itemID: 'sword', untilMs: 100 }],
    });

    const moved = [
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
        items: [{ item: sword, owner: null }],
      },
    });
  });

  test('#decideBatch returns the last relevant item deadline', () => {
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

    expect(
      submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [burn], {
        inUse: [
          { itemID: 'other', untilMs: 500 },
          { itemID: 'sword', untilMs: 150 },
        ],
      }).answer,
    ).toStrictEqual({ kind: 'in-use', untilMs: 150 });
  });

  test('#decideBatch returns no deadline for an item in use until its owner takes it off', () => {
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
    const burn = { kind: 'burn', from: { kind: 'avatar', avatarID: 'ada' }, goods };
    const submit = setupTest();

    const result = submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [burn], {
      inUse: [
        { itemID: 'sword', untilMs: null },
        { itemID: 'sword', untilMs: 150 },
      ],
    });

    expect(result).toStrictEqual({ state: initial, answer: { kind: 'in-use', untilMs: null } });
  });

  test('#collectGear keeps SQLite text order across Unicode page boundaries', () => {
    const ids = [
      ...Array.from({ length: 499 }, (_, index) => String(index)),
      '\uE000',
      '\u{10000}',
    ];

    const items = ids.map((id) => ({
      item: {
        id,
        base: 'steel',
        class: 'weapon',
        rarity: 'common',
        slots: 2,
        baseLines: [],
        affixes: [],
        madeFrom: [],
      },
      owner: 'ada',
    }));

    const state = buildMockState({ items });
    const first = collectGear(state, 'ada', null);

    expect(first.length).toStrictEqual(500);
    expect(first.at(-1)?.item.id).toStrictEqual('\uE000');

    const second = collectGear(state, 'ada', '\uE000');

    expect(second.map((row) => row.item.id)).toStrictEqual(['\u{10000}']);

    const both = collectGear(state, 'ada', '99');

    expect(both.map((row) => row.item.id)).toStrictEqual(['\uE000', '\u{10000}']);
  });

  test('#collectGear paginates free gear in item ID order', () => {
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

    const items = Array.from({ length: 505 }, (_, index) => ({
      item: { ...sword, id: String(505 - index).padStart(3, '0') },
      owner: 'ada',
    }));

    const gear = collectGear({ ...initial, items }, 'ada', '002');

    expect(gear).toStrictEqual(
      items
        .toReversed()
        .slice(2, 502)
        .map((row) => ({ kind: 'free', item: row.item })),
    );
  });
}
