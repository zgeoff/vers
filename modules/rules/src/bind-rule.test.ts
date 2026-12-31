import { expect, test } from 'bun:test';
import { buildEntries, createCore } from './avatar/index';
import { bindRule } from './bind-rule';
import { completeDraft } from './index';
import { buildContent } from './test-utils/chains/build-content';
import type { ApplyInput } from './types';

function setupTest() {
  const input: ApplyInput = {
    version: 7,
    avatarID: 'avatar1',
    mapSeed: 0,
    content: buildContent(),
    stage: null,
    facts: {
      read: (key) => ({
        kind: 'revealed-node',
        id: key.id,
        seed: '0'.repeat(32),
        contentsRoll: 0,
      }),
    },
    records: { read: () => {} },
  };

  const core = createCore();

  const draft = completeDraft(input, core, {
    kind: 'open-stage',
    body: {
      run: { kind: 'start', activityID: 'map-fight', nodeID: '0_0' },
      marks: [],
      weapon: null,
      'body-armour': null,
    },
  });

  return { input, core, draft, rule: buildEntries()['open-stage']() };
}

test('it stops a rule reading an undeclared fact', () => {
  const example = setupTest();
  const rule = bindRule({ ...example.rule, collectFacts: () => [] });

  expect(() => rule.applyEntry(example.input, example.core, example.draft)).toThrow(
    'Undeclared fact',
  );
});

test('it stops a rule reading an undeclared record', () => {
  const example = setupTest();
  const rule = bindRule({ ...example.rule, collectReads: () => [] });

  expect(() => rule.applyEntry(example.input, example.core, example.draft)).toThrow(
    'Undeclared record',
  );
});

test('it stops a rule reading a stored record of a different shape', () => {
  const example = setupTest();

  const input = {
    ...example.input,
    records: { read: () => ({ shape: 1, isCleared: false, starts: 1 }) },
  };

  expect(() => bindRule(example.rule).applyEntry(input, example.core, example.draft)).toThrow(
    'Invalid node record',
  );
});
