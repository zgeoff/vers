import { expect, test } from 'bun:test';
import { fillCounts } from './fill-counts';

test.each([
  { name: 'pays all of a thing with room', held: 0, paid: 'wolf-claw', amount: 3, added: 3 },
  { name: 'fills up to the most', held: 0, paid: 'wolf-head', amount: 2, added: 1 },
])('it $name', (row) => {
  const held = [{ name: row.paid, amount: row.held }];

  expect(fillCounts([{ name: row.paid, amount: row.amount }], held)).toStrictEqual([
    { name: row.paid, amount: row.added },
  ]);
});

test('it leaves out a thing that is full, and one that the content lacks', () => {
  const paid = [
    { name: 'wolf-head', amount: 1 },
    { name: 'gone', amount: 1 },
  ];

  expect(fillCounts(paid, [{ name: 'wolf-head', amount: 1 }])).toStrictEqual([]);
});
