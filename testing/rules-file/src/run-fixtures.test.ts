import { expect, test } from 'bun:test';
import { readRules } from './read-rules';
import { runFixtures } from './run-fixtures';
import { runRulesBuild } from './run-rules-build';

test('it matches the recorded answers from the built file', async () => {
  const file = await runRulesBuild();
  const rules = await readRules(file.source);

  const expected: unknown = await Bun.file(
    new URL('../../../modules/rules/chains/results.json', import.meta.url),
  ).json();

  expect(expected).toStrictEqual(runFixtures(rules));
});

test('it stores the worked wolf zero sword with its original lines', async () => {
  const file = await runRulesBuild();
  const rules = await readRules(file.source);

  const wolves = runFixtures(rules).wolves;

  expect(wolves[1]).toStrictEqual({
    kind: 'item',
    needs: null,
    item: {
      id: `${'a'.repeat(64)}:0:rusty-sword`,
      base: 'rusty-sword',
      class: 'sword',
      rarity: 'common',
      slots: 2,
      madeFrom: [],
      baseLines: [{ stat: 'fight/damage', amount: 2000 }],
      affixes: [],
    },
  });
});

test('it derives the starter key from the actual closing entry', async () => {
  const file = await runRulesBuild();
  const rules = await readRules(file.source);

  const starter = runFixtures(rules).starter;

  expect(starter.closing.id).toBe(
    'ef690beae7c0f0ee0b47da8a02e2a2aa729b1f44a8e1223362e2626eded6b23b',
  );

  expect(starter.steps).toHaveLength(1);
  expect(starter.drops).toHaveLength(1);

  expect(starter.drops[0]).toStrictEqual({
    kind: 'item',
    needs: null,
    item: {
      id: `${starter.closing.id}:0:rusty-sword`,
      base: 'rusty-sword',
      baseLines: [{ stat: 'fight/damage', amount: 2000 }],
      class: 'sword',
      rarity: 'common',
      slots: 2,
      affixes: [],
      madeFrom: [],
    },
  });
});

test('it notices different step hashes even if the final pay matches', async () => {
  const file = await runRulesBuild();
  const rules = await readRules(file.source);

  const altered = {
    ...rules,
    createStage(input: Parameters<typeof rules.createStage>[0]) {
      const stage = rules.createStage(input);

      return {
        ...stage,
        advance: (untilMs: number) =>
          stage.advance(untilMs).map((step) => ({ atMs: step.atMs, result: '0'.repeat(64) })),
      };
    },
  };

  const expected: unknown = await Bun.file(
    new URL('../../../modules/rules/chains/results.json', import.meta.url),
  ).json();

  expect(Bun.deepEquals(runFixtures(altered), expected)).toBe(false);
});

test('it records both publication difficulties and repeats the weighted encounter from its raw seed', async () => {
  const file = await runRulesBuild();
  const rules = await readRules(file.source);

  const result = runFixtures(rules);

  expect(
    result.samples.map((sample) => (sample.kind === 'played' ? sample.outcome.end : sample.reason)),
  ).toStrictEqual(['won', 'defeated', 'defeated', 'defeated', 'malformed']);

  expect(result.samples[3]).toMatchObject({ kind: 'played', outcome: result.effectOutcome });

  expect(result.samples[2]).toMatchObject({
    kind: 'played',
    outcome: {
      atMs: 14_251,
      total: {
        xp: 68,
        drops: [
          { enemy: 'bear', count: 4 },
          { enemy: 'wolf', count: 2 },
        ],
      },
    },
    xpChange: 66,
  });
});
