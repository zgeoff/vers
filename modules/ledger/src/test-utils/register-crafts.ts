import { buildMockState } from './build-mock-state';
import type { Checks } from './register-ledger-cases';

export function registerCrafts(suite: Checks) {
  const test = suite.test;
  const expect = suite.expect;
  const setupTest = suite.setupTest;

  test('#decideBatch lets a later move burn an earlier gift', () => {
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
    const burn = { kind: 'burn', from: ada, goods };
    const gift = { kind: 'give', from: ada, to: bo, goods };
    const submit = setupTest();

    const result = submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [
      gift,
      { ...burn, from: bo },
    ]);

    const moved = [
      { kind: 'item', itemID: 'sword', from: { kind: 'avatar', avatarID: 'ada' }, to: bo },
      { kind: 'item', itemID: 'sword', from: bo, to: null },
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

  test('#decideBatch burns the craft input and creates its replacement', () => {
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
    const craft = { kind: 'craft', itemID: 'sword', by: 'ada', craft: 'add', revision: 'current' };
    const submit = setupTest();
    const item = { ...sword, id: 'new', madeFrom: ['sword'] };

    const result = submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [craft], {
      crafts: [{ index: 0, result: { kind: 'made', item } }],
    });

    const moved = [
      { kind: 'item', itemID: 'sword', from: { kind: 'avatar', avatarID: 'ada' }, to: null },
      { kind: 'item', itemID: 'new', from: null, to: { kind: 'avatar', avatarID: 'ada' } },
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
        items: [
          { item: sword, owner: null },
          { item, owner: 'ada' },
        ],
      },
    });
  });

  test('#decideBatch refuses a changed recipe', () => {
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
    const craft = { kind: 'craft', itemID: 'sword', by: 'ada', craft: 'add', revision: 'current' };
    const submit = setupTest();

    expect(
      submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [craft], {
        crafts: [{ index: 0, result: { kind: 'changed' } }],
      }).answer,
    ).toStrictEqual({ kind: 'refused', why: 'craft-changed' });
  });

  test('#decideBatch refuses a newly received craft input', () => {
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
    const craft = { kind: 'craft', itemID: 'sword', by: 'ada', craft: 'add', revision: 'current' };
    const submit = setupTest();

    expect(
      submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [gift, { ...craft, by: 'bo' }])
        .answer,
    ).toStrictEqual({
      kind: 'refused',
      why: 'not-yours',
    });
  });

  test('#decideBatch returns unknown on a missing craft key', () => {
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
    const craft = { kind: 'craft', itemID: 'sword', by: 'ada', craft: 'add', revision: 'current' };
    const submit = setupTest();

    expect(submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [craft])).toStrictEqual({
      state: initial,
      answer: { kind: 'unknown' },
    });
  });

  test('#decideBatch refuses an incompatible craft', () => {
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
    const craft = { kind: 'craft', itemID: 'sword', by: 'ada', craft: 'add', revision: 'current' };
    const submit = setupTest();

    expect(
      submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [craft], {
        crafts: [{ index: 0, result: { kind: 'does-not-fit' } }],
      }).answer,
    ).toStrictEqual({ kind: 'refused', why: 'no-such-craft' });
  });

  test('#decideBatch rejects wrong craft ancestry', () => {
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
    const craft = { kind: 'craft', itemID: 'sword', by: 'ada', craft: 'add', revision: 'current' };
    const submit = setupTest();

    expect(
      submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [craft], {
        crafts: [{ index: 0, result: { kind: 'made', item: sword } }],
      }).answer,
    ).toStrictEqual({ kind: 'refused', why: 'malformed' });
  });

  test('#decideBatch checks later moves before returning in-use', () => {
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
      submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [burn, burn], {
        inUse: [{ itemID: 'sword', untilMs: 101 }],
      }).answer,
    ).toStrictEqual({ kind: 'refused', why: 'not-yours' });
  });

  test('#decideBatch refuses to craft a returned sword', () => {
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
    const craft = { kind: 'craft', itemID: 'sword', by: 'ada', craft: 'add', revision: 'current' };
    const submit = setupTest();
    const back = { ...gift, from: bo, to: ada };
    const item = { ...sword, id: 'new', madeFrom: ['sword'] };

    expect(
      submit({ nowMs: 100, expiresAtMs: 101, start: initial }, [gift, back, craft], {
        crafts: [{ index: 2, result: { kind: 'made', item } }],
      }),
    ).toStrictEqual({ state: initial, answer: { kind: 'refused', why: 'not-yours' } });
  });
}
