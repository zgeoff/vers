import { expect, test } from 'bun:test';
import { parseBuildRecord } from './parse-build-record';

test('it starts an avatar with empty slots and no chosen skill', () => {
  expect(parseBuildRecord(undefined)).toStrictEqual({ shape: 5, worn: {}, skillID: null });
});

test('it keeps the stored choices, whatever the slots are called', () => {
  const record = {
    shape: 5,
    worn: { weapon: 'sword1', 'ring-2': 'ring1' },
    skillID: 'heavy-swing',
  };

  expect(parseBuildRecord(record)).toStrictEqual(record);
});

test.each([
  { stored: null },
  { stored: [] },
  { stored: { shape: 3, worn: {}, skillID: null } },
  { stored: { shape: 5, worn: {} } },
  { stored: { shape: 5, skillID: null } },
  { stored: { shape: 5, worn: null, skillID: null } },
  { stored: { shape: 5, worn: [], skillID: null } },
  { stored: { shape: 5, worn: { weapon: null }, skillID: null } },
  { stored: { shape: 5, worn: { weapon: '' }, skillID: null } },
  { stored: { shape: 5, worn: { 'not a slot': 'sword1' }, skillID: null } },
  { stored: { shape: 5, worn: {}, skillID: 7 } },
  { stored: { shape: 5, worn: {}, skillID: null, ring: null } },
])('it rejects a malformed stored build %p', (row) => {
  expect(() => parseBuildRecord(row.stored)).toThrow('Invalid build record');
});

test('it rejects more worn items than an avatar can have', () => {
  const slots = Array.from({ length: 10 }, (_, index) => [`slot-${index}`, 'ring1'] as const);
  const full = { shape: 5, worn: Object.fromEntries(slots), skillID: null };

  expect(parseBuildRecord(full)).toStrictEqual(full);

  expect(() => parseBuildRecord({ ...full, worn: { ...full.worn, extra: 'ring1' } })).toThrow(
    'Invalid build record',
  );
});
