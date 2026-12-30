import { expect, test } from 'bun:test';
import type { Batch } from '../types';
import { batchSchema } from './batch-schema';

test('it accepts a batch that gives an item and gold', () => {
  const batch: Batch = {
    key: 'sale-1',
    moves: [
      {
        kind: 'give',
        from: { kind: 'avatar', avatarID: 'seller' },
        to: { kind: 'avatar', avatarID: 'buyer' },
        goods: { items: ['sword-1'], counts: [{ name: 'gold', amount: 15 }] },
      },
    ],
    consents: [],
  };

  expect(batchSchema.parse(batch)).toStrictEqual(batch);
});

test.each([
  ['names one item twice', { items: ['sword-1', 'sword-1'], counts: [] }],
  ['moves nothing', { items: [], counts: [] }],
  ['moves part of a count', { items: [], counts: [{ name: 'gold', amount: 0.5 }] }],
  ['takes a count away', { items: [], counts: [{ name: 'gold', amount: -1 }] }],
  ['carries an extra field', { items: ['sword-1'], counts: [], free: true }],
])('it rejects a batch that %s', (_title, goods) => {
  const batch = {
    key: 'sale-1',
    moves: [{ kind: 'burn', from: { kind: 'avatar', avatarID: 'seller' }, goods }],
    consents: [],
  };

  expect(batchSchema.safeParse(batch).success).toBeFalse();
});
