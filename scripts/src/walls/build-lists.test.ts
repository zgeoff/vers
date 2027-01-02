import { expect, test } from 'bun:test';
import { buildLists, readFormattedList } from './build-lists';

test('it reserves settled XP alongside fight and feature figures', () => {
  const lists = buildLists({
    features: [{ kind: 'solo', name: 'quest', exports: 1, figures: ['quest/finished'], stats: [] }],
    screens: [],
    faucets: {},
    removals: {},
  });

  expect(lists['libs/report/src/names.generated.ts']).toBe(
    'export type FigureName = "fight/kills" | "play/xp" | "quest/finished"\n',
  );
});

test('it lists how often each name lost its feature, one that is registered again too', () => {
  const lists = buildLists({
    features: [{ kind: 'solo', name: 'shop', exports: 1, figures: [], stats: [] }],
    screens: ['shop'],
    faucets: { shop: {} },
    removals: { former: 1, shop: 2 },
  });

  expect(lists['modules/feature/src/registration/removals.generated.ts']).toBe(
    'export const removals = {"former":1,"shop":2} as const\n',
  );
});

test('it tells the game which names have lost their feature for good', () => {
  const lists = buildLists({
    features: [{ kind: 'solo', name: 'shop', exports: 1, figures: [], stats: [] }],
    screens: ['shop'],
    faucets: { shop: {} },
    removals: { former: 1, shop: 2 },
  });

  expect(lists['services/game/src/faucets.generated.ts']).toBe(
    'export const faucets = {"shop":{}} as const\nexport const retired = ["former"] as const\n',
  );
});

test('it lets only a feature that runs on the server have rows that players share', () => {
  const lists = buildLists({
    features: [
      { kind: 'solo', name: 'shop', exports: 1, figures: [], stats: [] },
      { kind: 'online', name: 'league', exports: 1, figures: [], stats: [] },
    ],
    screens: [],
    faucets: {},
    removals: {},
  });

  expect(lists['services/features/src/features.generated.ts'])
    .toBe(`import { listFeature, listOnlineFeature } from '@vers/feature'
import { createLeague } from '@vers/league'
import { createShop } from '@vers/shop'

export const soloFeatures = [listFeature('shop', createShop)] as const
export const features = [...soloFeatures, listOnlineFeature('league', createLeague)] as const
`);
});

test('it generates the same stat names for item readers and StatName', () => {
  const lists = buildLists({
    features: [{ kind: 'effect', name: 'flame', exports: 1, figures: [], stats: ['flame/power'] }],
    screens: [],
    faucets: {},
    removals: {},
  });

  expect(lists['modules/stats/src/stat-names.generated.ts']).toBe(
    'export const statNames = ["fight/damage","fight/life","flame/power"] as const\n',
  );

  expect(lists['modules/stats/src/names.generated.ts']).toBe(
    'export type StatName = "fight/damage" | "fight/life" | "flame/power"\n',
  );
});

test('it separates imports and groups faucet amounts without changing names', async () => {
  const lists = buildLists({
    features: [{ kind: 'solo', name: 'stall', exports: 1, figures: [], stats: [] }],
    screens: ['stall', 'rare-stall'],
    faucets: { stall: [{ name: 'coin123456', amount: 1_000_000_000_000 }] },
    removals: {},
  });

  const solo = `import { listFeature } from '@vers/feature';
import { createStall } from '@vers/stall';

export const soloFeatures = [listFeature('stall', createStall)] as const;
`;

  const faucets = `export const faucets = { stall: [{ name: 'coin123456', amount: 1_000_000_000_000 }] } as const;
export const retired = [] as const;
`;

  const readList = (path: keyof typeof lists) => readFormattedList(path, lists[path]);

  const sources = await Promise.all([
    readList('services/features/src/features.generated.ts'),
    readList('modules/local-game/src/features.generated.ts'),
    readList('modules/game-client/src/screens.generated.ts'),
    readList('services/game/src/faucets.generated.ts'),
    readList('modules/local-game/src/faucets.generated.ts'),
  ]);

  expect(sources).toStrictEqual([
    `${solo}export const features = [...soloFeatures] as const;
`,
    solo,
    `import { screen as stall } from './stall';
import { screen as rareStall } from './rare-stall';

export const screens = { stall, 'rare-stall': rareStall } as const;
export const onlineScreens = [] as const;
`,
    faucets,
    faucets,
  ]);
});

test('it puts a blank line on each side of a list that takes several lines', async () => {
  const long = `['${'name'.repeat(15)}', '${'name'.repeat(15)}']`;

  const source = `export const a = [1];
export const b = ${long};
export const c = ${long};
export const d = [1];
export const e = [1];
`;

  const formatted = await readFormattedList('list.generated.ts', source);

  expect(formatted.match(/^(?:export.*|\].*|)$/gmu)).toStrictEqual([
    'export const a = [1];',
    '',
    'export const b = [',
    '];',
    '',
    'export const c = [',
    '];',
    '',
    'export const d = [1];',
    'export const e = [1];',
    '',
  ]);
});

test('it lists the features that run with no server, whose crafts the content may hold', () => {
  const lists = buildLists({
    features: [
      { kind: 'solo', name: 'shop', exports: 1, figures: [], stats: [] },
      { kind: 'online', name: 'market', exports: 1, figures: [], stats: [] },
      { kind: 'effect', name: 'flame', exports: 1, figures: [], stats: [] },
    ],
    screens: [],
    faucets: {},
    removals: {},
  });

  expect(lists['modules/rules/src/features.generated.ts']).toBe(
    'export const soloFeatureNames = ["shop"] as const\n',
  );
});

test('it lists the screens of the features that only the server runs', () => {
  const lists = buildLists({
    features: [
      { kind: 'solo', name: 'shop', exports: 1, figures: [], stats: [] },
      { kind: 'online', name: 'market', exports: 1, figures: [], stats: [] },
      { kind: 'online', name: 'league', exports: 1, figures: [], stats: [] },
    ],
    screens: ['market', 'shop'],
    faucets: {},
    removals: {},
  });

  expect(lists['modules/game-client/src/screens.generated.ts']).toEndWith(
    '\nexport const onlineScreens = ["market"] as const\n',
  );
});
