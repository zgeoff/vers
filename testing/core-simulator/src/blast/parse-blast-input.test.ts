import { expect, test } from 'bun:test';
import { parseBlastInput } from './parse-blast-input';

test.each([
  { input: { runs: 5 }, parsed: { seed: 1, limit: { runs: 5 } } },
  { input: { minutes: 0.5, seed: 7 }, parsed: { seed: 7, limit: { minutes: 0.5 } } },
])('it reads $input', (row) => {
  expect(parseBlastInput(row.input)).toStrictEqual(row.parsed);
});

test.each([{}, { runs: 5, minutes: 5 }, { runs: 0 }, { minutes: 0 }, { runs: 5, seed: -1 }])(
  'it refuses %o',
  (input) => {
    expect(() => parseBlastInput(input)).toThrow();
  },
);
