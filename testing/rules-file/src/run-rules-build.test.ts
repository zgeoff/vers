import { expect, test } from 'bun:test';
import { runRulesBuild } from './run-rules-build';

test('it builds the same single portable file twice', async () => {
  const first = await runRulesBuild();
  const second = await runRulesBuild();

  expect(second).toStrictEqual(first);
  expect(first.hash).toBe(new Bun.CryptoHasher('sha256').update(first.source).digest('hex'));
  expect(Bun.gzipSync(new TextEncoder().encode(first.source)).length).toBeLessThanOrEqual(48_000);
  expect(new Bun.Transpiler({ loader: 'js' }).scanImports(first.source)).toStrictEqual([]);
});

test.each([
  ['rules/src/avatar/pick-build.ts', '200_000', '200_001'],
  ['rules/src/avatar/pick-build.ts', '20_000', '20_001'],
  ['rules/src/avatar/build-win-xp.ts', '25', '26'],
  ['worldmap/src/consts.ts', '2.9', '2.8'],
  ['rules/src/avatar/map/build-encounter.ts', 'waveCountMin', 'waveCountMax'],
  ['fight/src/encounters/arrivals/index.ts', 'arrived + 1', 'arrived + 2'],
  [
    'rules/src/run-fight-sample.ts',
    'chanceMillionths: line.chance',
    'chanceMillionths: line.chance + 1',
  ],
  ['rules/src/roll-drops.ts', '999_999', '999_998'],
])('it hashes a change in %s to %s', async (file, original, replacement) => {
  const originalFile = await runRulesBuild();

  const changed = await runRulesBuild([
    {
      name: 'change-one-rule',
      setup(builder) {
        const filter = new RegExp(`/modules/${file.replaceAll('.', '[.]')}$`, 'u');

        builder.onLoad({ filter }, async (args) => {
          const source = await Bun.file(args.path).text();

          return { contents: source.replace(original, replacement), loader: 'ts' };
        });
      },
    },
  ]);

  expect(changed.hash).not.toBe(originalFile.hash);
});

test('it keeps the content parser outside the released file', async () => {
  const loaded: Array<string> = [];

  await runRulesBuild([
    {
      name: 'observe-content',
      setup(builder) {
        builder.onLoad({ filter: /\/rules\/src\/avatar\/content\//u }, (args) => {
          loaded.push(args.path);
        });
      },
    },
  ]);

  expect(loaded).toStrictEqual([]);
});
