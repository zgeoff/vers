import { expect, test } from 'bun:test';
import { isJson } from '@vers/canonical-json';
import { buildChains, runReplay } from '@vers/rules/fixtures';
import invariant from 'tiny-invariant';
import { readRules } from './read-rules';
import { runRulesBuild } from './run-rules-build';

test('it plays a kind of fight that one more line in the list adds, from before any enemy comes', async () => {
  const file = await runRulesBuild([
    {
      name: 'add-a-kind',
      setup(builder) {
        builder.onLoad(
          { filter: /\/modules\/fight\/src\/encounters\/index[.]ts$/u },
          async (args) => {
            const list = await Bun.file(args.path).text();

            const line = "export { createAmbush } from '../test-utils/ambush/index';";

            return { contents: `${list}${line}`, loader: 'ts' };
          },
        );
      },
    },
  ]);

  const rules = await readRules(file.source);

  const starter = buildChains().find((chain) => chain.name === 'starter');

  invariant(starter);

  const opened = JSON.stringify(runReplay(rules, starter).opening.stated.core);

  const ambushed: unknown = JSON.parse(
    opened.replace('"kind":"waves"', '"kind":"ambush","afterMs":3000'),
  );

  invariant(isJson(ambushed));

  const saved = rules.readCore(ambushed).openStage;

  invariant(saved);

  const arrivals: Array<number> = [];

  const stage = rules.createStage(saved.input, {
    onMoment: (moment) => {
      if (moment.kind === 'enemies-arrived') {
        arrivals.push(moment.atUs);
      }
    },
  });

  stage.advance(1000);

  const waiting = stage.readSnapshot();

  stage.advance(60_000);

  expect({
    waiting: [
      waiting.encounter.progress,
      waiting.fighters.map((fighter) => [fighter.id, fighter.next]),
    ],
    arrivals,
    end: stage.readOutcome().end,
    progress: stage.readSnapshot().encounter.progress,
  }).toStrictEqual({
    waiting: [
      'An ambush waits for 3000 ms',
      [['avatar-0', { skillID: 'weapon', progressPerMille: 0, readyAtMs: null }]],
    ],
    arrivals: [3_000_000],
    end: 'won',
    progress: 'Ambushed',
  });
});

test('it builds the same single portable file twice', async () => {
  const first = await runRulesBuild();
  const second = await runRulesBuild();

  expect(second).toStrictEqual(first);
  expect(first.hash).toBe(new Bun.CryptoHasher('sha256').update(first.source).digest('hex'));
  expect(Bun.gzipSync(new TextEncoder().encode(first.source)).length).toBeLessThanOrEqual(48_000);
  expect(new Bun.Transpiler({ loader: 'js' }).scanImports(first.source)).toStrictEqual([]);
});

test.each([
  ['rules/src/avatar/pick-build.ts', 'level - 1', 'level - 2'],
  ['rules/src/avatar/map/build-enemy.ts', 'difficulty - 1', 'difficulty - 2'],
  ['rules/src/avatar/build-win-xp.ts', '25', '26'],
  ['worldmap/src/consts.ts', '2.9', '2.8'],
  [
    'fight/src/encounters/waves/index.ts',
    'rollRange(policy.waveCountMin',
    'rollRange(policy.waveSizeMin',
  ],
  ['fight/src/encounters/arrivals/index.ts', 'arrived + 1', 'arrived + 2'],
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
