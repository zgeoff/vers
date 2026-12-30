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
  ['one item twice', { items: ['sword-1', 'sword-1'], counts: [] }, 'custom', ['items']],
  [
    'one count twice',
    {
      items: [],
      counts: [
        { name: 'gold', amount: 1 },
        { name: 'gold', amount: 2 },
      ],
    },
    'custom',
    ['counts'],
  ],
  ['nothing', { items: [], counts: [] }, 'custom', []],
  [
    'part of a count',
    { items: [], counts: [{ name: 'gold', amount: 0.5 }] },
    'invalid_type',
    ['counts', 0, 'amount'],
  ],
  [
    'a count below 1',
    { items: [], counts: [{ name: 'gold', amount: -1 }] },
    'too_small',
    ['counts', 0, 'amount'],
  ],
  [
    'a field the ledger has no use for',
    { items: ['sword-1'], counts: [], free: true },
    'unrecognized_keys',
    [],
  ],
])('it rejects a batch that burns %s', (_title, goods, code, path) => {
  const batch = {
    key: 'sale-1',
    moves: [{ kind: 'burn', from: { kind: 'avatar', avatarID: 'seller' }, goods }],
    consents: [],
  };

  const result = batchSchema.safeParse(batch);

  expect(result.error?.issues).toStrictEqual([
    expect.objectContaining({ code, path: ['moves', 0, 'goods', ...path] }),
  ]);
});
