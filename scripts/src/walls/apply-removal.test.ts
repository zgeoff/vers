import { expect, onTestFinished, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { applyRemoval } from './apply-removal';
import { readRemovalOptions } from './read-removal-options';

function setupTest() {
  const root = mkdtempSync(join(tmpdir(), 'apply-removal-'));

  onTestFinished(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };

  write('modules/effect-flame/package.json', '{"name":"@vers/effect-flame"}');
  write('testing/effect-flame-suite/package.json', '{"name":"@vers/effect-flame-suite"}');

  write(
    'modules/rules/package.json',
    '{"name":"@vers/rules","dependencies":{"@vers/effect-flame":"workspace:*"}}',
  );

  write('modules/play/starting-content.json', '{\n  "lines": ["flame/power"]\n}\n');

  for (const folder of [
    'modules/rules/src',
    'modules/stats/src',
    'modules/feature/src/registration',
    'modules/game-client/src',
    'services/features/src',
    'services/game/src',
    'modules/local-game/src',
    'libs/report/src',
  ]) {
    mkdirSync(join(root, folder), { recursive: true });
  }

  const identity = ['-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid'];

  for (const args of [
    ['init', '-q'],
    ['add', '.'],
    [...identity, 'commit', '-qm', 'fixture'],
  ]) {
    Bun.spawnSync(['git', ...args], readRemovalOptions(root));
  }

  const inventory = {
    features: [
      {
        name: 'flame',
        kind: 'effect' as const,
        exports: 1,
        figures: [],
        stats: ['flame/power'],
      },
    ],
    screens: [],
    removals: {},
    faucets: {},
  };

  return { root, write, inventory };
}

test('it removes an effect in place, and lists the content that still names it', async () => {
  const ctx = setupTest();

  const result = await applyRemoval(ctx.root, ['flame'], ctx.inventory);

  expect(result).toStrictEqual({
    faults: [],
    folders: ['modules/effect-flame/', 'testing/effect-flame-suite/'],
    contentLines: ['modules/play/starting-content.json:2: "lines": ["flame/power"]'],
  });

  expect(existsSync(join(ctx.root, 'modules/effect-flame'))).toBe(false);

  expect(readFileSync(join(ctx.root, 'modules/rules/package.json'), 'utf8')).toBe(
    '{"name":"@vers/rules","dependencies":{}}',
  );

  expect(readFileSync(join(ctx.root, 'modules/stats/src/names.generated.ts'), 'utf8')).toBe(
    "export type StatName = 'fight/damage' | 'fight/life';\n",
  );
});

test.each([
  'modules/effect-flame/src/draft.ts',
  'modules/effect-flame/dist/draft.ts',
  'modules/effect-flame/.env.local',
])('it keeps a folder that holds work nobody committed: %s', async (path) => {
  const ctx = setupTest();

  ctx.write('.gitignore', '.env.local\nnode_modules/\n');
  ctx.write('modules/effect-flame/node_modules/tool/index.js', '');
  ctx.write(path, 'export {}');

  const result = await applyRemoval(ctx.root, ['flame'], ctx.inventory);

  expect(result.faults).toStrictEqual([
    { check: 8, message: `Commit or remove your changes to ${path}.` },
  ]);

  expect(existsSync(join(ctx.root, path))).toBe(true);
});
