import { expect, test } from 'bun:test';
import { parseBlastInput } from './parse-blast-input';

test.each([
  [{ runs: 9000 }, { seed: 1, limit: { runs: 9000 } }],
  [
    { minutes: 0.5, seed: 302 },
    { seed: 302, limit: { minutes: 0.5 } },
  ],
])('it reads the limit and the first seed from %o', (input, parsed) => {
  expect(parseBlastInput(input)).toStrictEqual(parsed);
});

test.each([
  [{}],
  [{ runs: 1, minutes: 1 }],
  [{ runs: 0 }],
  [{ minutes: 0 }],
  [{ runs: 1, seed: -1 }],
  [{ runs: 3, seed: Number.MAX_SAFE_INTEGER }],
])('it refuses %o', (input) => {
  expect(() => parseBlastInput(input)).toThrow();
});
