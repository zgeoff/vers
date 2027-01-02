import { expect, test } from 'bun:test';
import { collectRemoval } from './collect-removal';

function setupTest() {
  const shape = { exports: 1, figures: [], stats: [] };

  const manifests = new Map([
    ['modules/stall/package.json', '{"name":"@vers/stall"}'],
    ['modules/stall-and-guild/package.json', '{"name":"@vers/stall-and-guild"}'],
    ['modules/guild/package.json', '{"name":"@vers/guild"}'],
    ['modules/effect-flame/package.json', '{"name":"@vers/effect-flame"}'],
    [
      'modules/rules/package.json',
      '{"name":"@vers/rules","dependencies":{"@vers/effect-flame":"workspace:*"}}',
    ],
    [
      'testing/stall-suite/package.json',
      '{"name":"@vers/stall-suite","dependencies":{"@vers/stall":"workspace:*"}}',
    ],
  ]);

  const tree = {
    features: [
      { ...shape, name: 'stall', kind: 'solo' as const },
      { ...shape, name: 'stall-and-guild', kind: 'solo' as const },
      { ...shape, name: 'guild', kind: 'solo' as const },
      { ...shape, name: 'flame', kind: 'effect' as const },
    ],
    paths: [...manifests.keys()],
    manifests,
    registrations: ['modules/rules/package.json'],
  };

  return { tree };
}

test.each(['stall', 'modules/stall', 'modules/stall/'])(
  'it takes what joins a feature to another along with it, asked as %s',
  (asked) => {
    const ctx = setupTest();
    const removal = collectRemoval([asked], ctx.tree);

    expect(removal).toStrictEqual({
      removed: ctx.tree.features.slice(0, 2),
      folders: ['modules/stall/', 'modules/stall-and-guild/', 'testing/stall-suite/'],
      packages: ['@vers/stall', '@vers/stall-and-guild', '@vers/stall-suite'],
      links: [],
    });
  },
);

test.each(['flame', 'effect-flame', 'modules/effect-flame'])(
  'it takes an effect and its browser tests, asked as %s',
  (asked) => {
    const ctx = setupTest();

    const journeys = [
      'testing/device-suite/e2e/effect-flame/burn.test.ts',
      'testing/device-suite/e2e/flame/burn.test.ts',
    ];

    const removal = collectRemoval([asked], {
      ...ctx.tree,
      paths: [...ctx.tree.paths, ...journeys],
    });

    expect(removal).toStrictEqual({
      removed: ctx.tree.features.slice(3),
      folders: ['modules/effect-flame/', 'testing/device-suite/e2e/effect-flame/'],
      packages: ['@vers/effect-flame'],
      links: [],
    });
  },
);

test.each([
  ['devDependencies', 'workspace:*'],
  ['dependencies', 'workspace:^'],
])('it lists a registration that holds what goes in its %s at %s', (section, version) => {
  const ctx = setupTest();

  ctx.tree.manifests.set(
    'modules/rules/package.json',
    JSON.stringify({ name: '@vers/rules', [section]: { '@vers/effect-flame': version } }),
  );

  const removal = collectRemoval(['flame'], ctx.tree);

  expect(removal?.links).toStrictEqual([
    'modules/rules/package.json depends on @vers/effect-flame',
  ]);
});

test('it takes the feature of a folder when an effect has its name', () => {
  const ctx = setupTest();
  const guild = { name: 'guild', kind: 'solo' as const, exports: 1, figures: [], stats: [] };
  const features = [guild, { ...guild, kind: 'effect' as const }];
  const named = collectRemoval(['guild'], { ...ctx.tree, features });
  const folder = collectRemoval(['modules/guild'], { ...ctx.tree, features });

  expect(named).toBeNull();
  expect(folder?.removed).toStrictEqual([guild]);
});

test('it lists each package that stays and depends on what goes', () => {
  const ctx = setupTest();

  ctx.tree.manifests.set(
    'modules/guild/package.json',
    '{"name":"@vers/guild","devDependencies":{"@vers/stall":"workspace:*"}}',
  );

  const removal = collectRemoval(['stall'], ctx.tree);

  expect(removal?.links).toStrictEqual(['modules/guild/package.json depends on @vers/stall']);
});

test('it takes two features at once, and what joins them', () => {
  const ctx = setupTest();
  const removal = collectRemoval(['stall', 'guild'], ctx.tree);

  expect(removal).toStrictEqual({
    removed: ctx.tree.features.slice(0, 3),
    folders: [
      'modules/stall/',
      'modules/stall-and-guild/',
      'modules/guild/',
      'testing/stall-suite/',
    ],
    packages: ['@vers/stall', '@vers/stall-and-guild', '@vers/guild', '@vers/stall-suite'],
    links: [],
  });
});

test.each([[[]], [['stall', 'gone']]])('it refuses to take %j', (asked) => {
  const ctx = setupTest();

  expect(collectRemoval(asked, ctx.tree)).toBeNull();
});
