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
    '1ddbe15ef2927ec20b64df51ae8e961f2e21caf3d7f714a4a6869d0df9ceee1f',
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
      rarity: 'magic',
      slots: 2,
      affixes: [
        {
          affix: 'jagged',
          group: 'bleeding',
          line: { stat: 'bleeding/chance', amount: 88_188 },
          roll: 763,
        },
        { affix: 'keen', group: 'damage', line: { stat: 'fight/damage', amount: 688 }, roll: 375 },
      ],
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

test('it records an encounter at both difficulties, and repeats the weighted fight from its seed', async () => {
  const file = await runRulesBuild();
  const rules = await readRules(file.source);

  const result = runFixtures(rules);

  expect(result.encounters.map((entry) => entry.outcome.end)).toStrictEqual([
    'won',
    'defeated',
    'defeated',
    'defeated',
  ]);

  expect(result.encounters[3]?.outcome).toStrictEqual(result.effectOutcome);

  expect(result.encounters[2]?.outcome).toMatchObject({
    atMs: 14_251,
    total: {
      xp: 68,
      drops: [
        { enemy: 'bear', count: 4 },
        { enemy: 'wolf', count: 2 },
      ],
    },
  });
});
