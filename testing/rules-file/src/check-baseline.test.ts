import { expect, test } from 'bun:test';
import * as rules from '@vers/rules';
import { buildChains, playChains } from '@vers/rules/fixtures';
import { checkBaseline } from './check-baseline';

test('it rejects incompatible saved states even after recording new results', () => {
  const results = playChains(rules, buildChains());
  const previous = { playFormat: 1, results: { ...results, shape: 2 } };

  expect(() => {
    checkBaseline(rules, previous);
  }).toThrow('Shape changed');
});

test('it accepts the results it recorded', () => {
  const results = playChains(rules, buildChains());

  expect(() => {
    checkBaseline(rules, { playFormat: 1, results });
  }).not.toThrow();
});

test('it refuses an app number lower than the recorded one', () => {
  const results = playChains(rules, buildChains());

  expect(() => {
    checkBaseline(rules, { playFormat: 1, results: { ...results, lowestAppNumber: 2 } });
  }).toThrow('app number');
});
