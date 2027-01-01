import { expect, test } from 'bun:test';
import { parseNodeRecord } from './parse-node-record';

test('it starts an unseen node at zero starts with no clear', () => {
  expect(parseNodeRecord(undefined)).toStrictEqual({ shape: 6, starts: 0, isCleared: false });
});

test.each([
  { shape: 6, starts: 1, isCleared: false },
  { shape: 6, starts: Number.MAX_SAFE_INTEGER, isCleared: true },
])('it keeps the stored starts and clear flag for %p', (record) => {
  expect(parseNodeRecord(record)).toStrictEqual(record);
});

test('it rejects an array in place of a node', () => {
  expect(() => parseNodeRecord([])).toThrow();
});

test.each([
  null,
  { shape: 1, starts: 1, isCleared: true },
  { shape: 6, starts: -1, isCleared: false },
  { shape: 6, starts: 1.5, isCleared: false },
  { shape: 6, starts: Number.MAX_SAFE_INTEGER + 1, isCleared: false },
  { shape: 6, starts: 0, isCleared: 0 },
  { shape: 6, starts: 0 },
  { shape: 6, starts: 0, isCleared: true, extra: true },
])('it rejects a malformed stored node %p', (record) => {
  expect(() => parseNodeRecord(record)).toThrow();
});
