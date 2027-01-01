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
    const removal = collectRemoval(asked, ctx.tree);

    expect(removal).toStrictEqual({
      removed: ctx.tree.features.slice(0, 2),
      folders: ['modules/stall/', 'modules/stall-and-guild/', 'testing/stall-suite/'],
      packages: ['@vers/stall', '@vers/stall-and-guild', '@vers/stall-suite'],
      links: [],
    });
  },
);

test.each(['flame', 'effect-flame', 'modules/effect-flame'])(
  'it takes an effect, asked as %s',
  (asked) => {
    const ctx = setupTest();
    const removal = collectRemoval(asked, ctx.tree);

    expect(removal).toStrictEqual({
      removed: ctx.tree.features.slice(3),
      folders: ['modules/effect-flame/'],
      packages: ['@vers/effect-flame'],
      links: [],
    });
  },
);

test('it lists each package that stays and depends on what goes', () => {
  const ctx = setupTest();

  ctx.tree.manifests.set(
    'modules/guild/package.json',
    '{"name":"@vers/guild","devDependencies":{"@vers/stall":"workspace:*"}}',
  );

  const removal = collectRemoval('stall', ctx.tree);

  expect(removal?.links).toStrictEqual(['modules/guild/package.json depends on @vers/stall']);
});
