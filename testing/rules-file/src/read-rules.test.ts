import { expect, test } from 'bun:test';
import { LOWEST_APP_NUMBER } from '@vers/rules/fixtures';
import { hashContract } from './hash-contract';
import { readRules } from './read-rules';
import { runRulesBuild } from './run-rules-build';

test('it pins the app number to the signatures and runtime exports', async () => {
  const file = await runRulesBuild();
  const rules = await readRules(file.source);
  const inventory: unknown = await Bun.file(new URL('../../../walls.json', import.meta.url)).json();

  expect({
    number: LOWEST_APP_NUMBER,
    signatures: hashContract(inventory),
    methods: Object.keys(rules).toSorted(),
  }).toStrictEqual({
    number: 1,
    signatures: '7a476b82d718cd8da465372d8df49e7b18ffce8ca4c52b60c282c67788e4fb1b',
    methods: [
      'applyEntry',
      'buildFightSample',
      'buildStageInput',
      'collectFacts',
      'collectReads',
      'completeDraft',
      'createCore',
      'createStage',
      'pickEntryRole',
      'pickLevel',
      'readCore',
      'readRecord',
      'rollDrops',
    ],
  });
});

test.each(['rules/ApplyInput.extra', 'fight/Stage.extra', 'rules/FightSampleInput.extra'])(
  'it tracks a signature change through %s',
  async (path) => {
    const inventory: unknown = await Bun.file(
      new URL('../../../walls.json', import.meta.url),
    ).json();

    if (
      inventory === null ||
      typeof inventory !== 'object' ||
      !('types' in inventory) ||
      inventory.types === null ||
      typeof inventory.types !== 'object'
    ) {
      throw new TypeError('Missing types');
    }

    expect(hashContract({ types: { ...inventory.types, [path]: 'string' } })).not.toBe(
      hashContract(inventory),
    );
  },
);

test('it follows a type from any package reached by a rule', () => {
  const types = {
    'rules/Rules.applyEntry(0)': 'ApplyInput',
    'rules/ApplyInput.rolls': 'RollStream',
    'rolls/RollStream.rollRange(0)': 'number',
  };

  expect(hashContract({ types })).not.toBe(
    hashContract({ types: { ...types, 'rolls/RollStream.rollRange(0)': 'string' } }),
  );
});
