import { expect, test } from 'bun:test';
import { collectWornIDs } from './collect-worn-ids';

test('it gives the worn items in the order of the names of their slots, however they were written', () => {
  expect([
    collectWornIDs({ weapon: 'sword1', helmet: 'cap1' }),
    collectWornIDs({ helmet: 'cap1', weapon: 'sword1' }),
  ]).toStrictEqual([
    ['cap1', 'sword1'],
    ['cap1', 'sword1'],
  ]);
});

test('it names an item once when a start puts it in two slots', () => {
  expect(collectWornIDs({ 'ring-1': 'ring1', 'ring-2': 'ring1' })).toStrictEqual(['ring1']);
});

test('it gives nothing for an avatar that wears nothing', () => {
  expect(collectWornIDs({})).toStrictEqual([]);
});
