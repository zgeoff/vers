import { expect, test } from 'bun:test';
import { buildLists, readFormattedList } from './build-lists';

test('it reserves settled XP alongside fight and feature figures', () => {
  const lists = buildLists({
    features: [{ area: 'solo', name: 'quest', exports: 1, figures: ['quest/finished'], stats: [] }],
    screens: [],
    faucets: {},
    retired: [],
  });

  expect(lists['libs/report/src/names.generated.ts']).toBe(
    'export type FigureName = "fight/kills" | "play/xp" | "quest/finished"\n',
  );
});

test('it keeps reader retirement independent of new registrations and in sync with faucets', () => {
  const retired = ['former'];
  const empty = buildLists({ features: [], screens: [], faucets: {}, retired });

  const registered = buildLists({
    features: [{ area: 'solo', name: 'shop', exports: 1, figures: [], stats: [] }],
    screens: ['shop'],
    faucets: { shop: {} },
    retired,
  });

  const path = 'modules/solo/feature/src/registration/retired.generated.ts';

  expect(registered[path]).toBe(empty[path]);
  expect(registered[path]).toBe('export const retired = ["former"] as const\n');
  expect(registered['services/game/src/faucets.generated.ts']).toContain(registered[path]);
});

test('it separates imports and groups faucet amounts without changing names', async () => {
  const lists = buildLists({
    features: [{ area: 'solo', name: 'stall', exports: 1, figures: [], stats: [] }],
    screens: ['stall', 'rare-stall'],
    faucets: { stall: [{ name: 'coin123456', amount: 1_000_000_000_000 }] },
    retired: [],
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
    readList('apps/offline/src/features.generated.ts'),
    readList('apps/web/src/shared/screens.generated.ts'),
    readList('services/game/src/faucets.generated.ts'),
    readList('apps/offline/src/faucets.generated.ts'),
  ]);

  expect(sources).toStrictEqual([
    `${solo}export const features = [...soloFeatures] as const;
`,
    solo,
    `import { screen as stall } from '../features/stall';
import { screen as rareStall } from '../features/rare-stall';

export { ScreenProvider } from './use-feature';
export const screens = { stall, 'rare-stall': rareStall } as const;
`,
    faucets,
    faucets,
  ]);
});
