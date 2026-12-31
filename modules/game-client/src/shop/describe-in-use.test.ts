import { expect, test } from 'bun:test';
import { describeInUse } from './describe-in-use';

test.each([
  { untilMs: 0, expected: 'In use until 1970-01-01T00:00:00.000Z.' },
  { untilMs: null, expected: 'In use. Take it off to sell it.' },
])('it says how an item in use until $untilMs gets free', (row) => {
  const text = describeInUse(row.untilMs);

  expect(text).toBe(row.expected);
});
