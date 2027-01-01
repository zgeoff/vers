import { expect, test } from 'bun:test';
import * as rules from './index';
import { isRules } from './is-rules';
import { isRulesFile } from './is-rules-file';

test('it accepts an older file that exports a retired function and lacks a newer one', () => {
  const { buildEncounter, ...game } = rules;
  const older = { ...game, buildFightSample: buildEncounter };

  expect({ game: isRules(older), tool: isRulesFile(older) }).toStrictEqual({
    game: true,
    tool: false,
  });
});

test('it refuses a file that lacks a function the game calls', () => {
  const { rollDrops, ...rest } = rules;

  expect({
    rest: isRules(rest),
    wrong: isRules({ ...rest, rollDrops: [rollDrops] }),
    none: isRules(null),
  }).toStrictEqual({ rest: false, wrong: false, none: false });
});

test('it accepts what this checkout exports, for the game and for a tool', () => {
  expect([isRules(rules), isRulesFile(rules)]).toStrictEqual([true, true]);
});
