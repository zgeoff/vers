import { expect, test } from 'bun:test';
import { parseDeleteArgs } from './parse-delete-args';

test.each([
  { args: ['stall'], asked: ['stall'], isApplying: false, hasJourneys: false },
  { args: ['stall', 'guild'], asked: ['stall', 'guild'], isApplying: false, hasJourneys: false },
  { args: ['stall', '--apply'], asked: ['stall'], isApplying: true, hasJourneys: false },
  {
    args: ['stall', 'guild', '--journeys'],
    asked: ['stall', 'guild'],
    isApplying: false,
    hasJourneys: true,
  },
])('it reads $args', (row) => {
  expect(parseDeleteArgs(row.args)).toStrictEqual({
    kind: 'parsed',
    asked: row.asked,
    isApplying: row.isApplying,
    hasJourneys: row.hasJourneys,
  });
});

test.each([[['stall', '--aply']], [['stall', '--apply', '--journeys']]])(
  'it refuses %j',
  (args) => {
    expect(parseDeleteArgs(args)).toStrictEqual({
      kind: 'refused',
      message: `Expected --apply, --journeys or nothing beside the names, not ${args.slice(1).join(' ')}.`,
    });
  },
);
