import { expect, test } from 'bun:test';
import { parseRecordKey } from './parse-record-key';

test.each([
  { kind: 'node', id: '0_0' },
  { kind: 'build', id: 'build' },
])('it reads the key %p', (key) => {
  expect(parseRecordKey(key)).toStrictEqual(key);
});

test.each([
  { stored: null },
  { stored: 'node' },
  { stored: ['node', '0_0'] },
  { stored: { kind: 'node' } },
  { stored: { kind: 'node', id: 1 } },
  { stored: { kind: 'node', id: '0_0', extra: 1 } },
  { stored: { kind: 'build', id: 'other' } },
  { stored: { kind: 'weather', id: '0_0' } },
])('it finds no key in %p', (row) => {
  expect(parseRecordKey(row.stored)).toBeUndefined();
});
