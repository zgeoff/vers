import { expect, test } from 'bun:test';
import { checkChanges } from './check-changes';

test('it rejects a debit missing from the receipt', () => {
  const empty = { items: [], holds: [], balances: [] };
  const before = { ...empty, balances: [{ owner: 'ada', name: 'gold', amount: 1 }] };

  expect(() => {
    checkChanges(before, empty, [], {
      signed: new Set(['ada']),
      feature: 'market',
      most: 10,
      price: 1,
      mint: false,
      worn: '',
    });
  }).toThrow('Missing rows');
});
