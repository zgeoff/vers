import { expect, test } from 'bun:test';
import * as rules from '@vers/rules';
import { buildChains, playChains } from '@vers/rules/fixtures';
import { checkBaseline } from './check-baseline';

test('it rejects incompatible saved states even after recording new results', () => {
  const results = playChains(rules, buildChains());
  const previous = { playFormat: 1, results: { ...results, shape: 2 } };

  expect(() => {
    checkBaseline(rules, previous, 'same', 'same');
  }).toThrow('Shape changed');
});

test('it ties a changed compiled signature to a higher app number', () => {
  const results = playChains(rules, buildChains());

  expect(() => {
    checkBaseline(rules, { playFormat: 1, results }, 'old', 'new');
  }).toThrow('app number');

  expect(() => {
    checkBaseline(
      rules,
      { playFormat: 1, results: { ...results, lowestAppNumber: 0 } },
      'old',
      'new',
    );
  }).not.toThrow();
});
