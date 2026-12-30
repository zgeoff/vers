import { expect, test } from 'bun:test';
import { LOWEST_APP_NUMBER } from '@vers/rules/fixtures';
import { readRules } from './read-rules';
import { runRulesBuild } from './run-rules-build';

test('it pins the app number to the runtime exports', async () => {
  const file = await runRulesBuild();
  const rules = await readRules(file.source);

  expect({ number: LOWEST_APP_NUMBER, methods: Object.keys(rules).toSorted() }).toStrictEqual({
    number: 1,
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
