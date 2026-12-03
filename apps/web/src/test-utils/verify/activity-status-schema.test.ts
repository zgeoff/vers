import { expect, test } from 'bun:test';
import { ActivityStatusSchema } from './activity-status-schema';

test('it parses an activity row that holds a whole-number head and a status', () => {
  expect(ActivityStatusSchema.parse({ appendedHead: 3, status: 'active' })).toStrictEqual({
    appendedHead: 3,
    status: 'active',
  });
});

test('it rejects an activity row whose head is not a whole number', () => {
  expect(
    ActivityStatusSchema.safeParse({ appendedHead: 1.5, status: 'active' }).success,
  ).toBeFalse();
});

test('it rejects an activity row with no status', () => {
  expect(ActivityStatusSchema.safeParse({ appendedHead: 1 }).success).toBeFalse();
});
