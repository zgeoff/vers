import { expect, test } from 'bun:test';
import { parseBuildRecord } from './parse-build-record';

test('it starts an avatar with empty slots and no chosen skill', () => {
  expect(parseBuildRecord(undefined)).toStrictEqual({
    shape: 3,
    weapon: null,
    'body-armour': null,
    skillID: null,
  });
});

test('it keeps the stored choices', () => {
  const record = { shape: 3, weapon: 'sword1', 'body-armour': null, skillID: 'heavy-swing' };

  expect(parseBuildRecord(record)).toStrictEqual(record);
});

test.each([
  { stored: null },
  { stored: [] },
  { stored: { shape: 2, weapon: null, 'body-armour': null, skillID: null } },
  { stored: { shape: 3, weapon: null, 'body-armour': null } },
  { stored: { shape: 3, weapon: 1, 'body-armour': null, skillID: null } },
  { stored: { shape: 3, weapon: '', 'body-armour': null, skillID: null } },
  { stored: { shape: 3, weapon: null, 'body-armour': true, skillID: null } },
  { stored: { shape: 3, weapon: null, 'body-armour': null, skillID: 7 } },
  { stored: { shape: 3, weapon: null, 'body-armour': null, skillID: null, ring: null } },
])('it rejects a malformed stored build %p', (row) => {
  expect(() => parseBuildRecord(row.stored)).toThrow('Invalid build record');
});
