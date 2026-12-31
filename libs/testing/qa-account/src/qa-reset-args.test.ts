import { expect, test } from 'bun:test';
import { parseArgs, resolveArgs } from 'gunshi';
import { QA_RESET_ARGS } from './qa-reset-args';

test('it resets the progress of the account on a loopback host by default', () => {
  const resolved = resolveArgs(
    QA_RESET_ARGS,
    parseArgs(['--user', 'tester', '--origin', 'http://localhost:3000']),
  );

  expect(resolved.error).toBeUndefined();

  expect({ ...resolved.values }).toStrictEqual({
    all: false,
    origin: 'http://localhost:3000',
    user: 'tester',
    yes: false,
  });
});

test('it reads the all and yes flags', () => {
  const resolved = resolveArgs(
    QA_RESET_ARGS,
    parseArgs(['--user', 'tester', '--origin', 'https://app.example.dev', '--all', '--yes']),
  );

  expect({ ...resolved.values }).toStrictEqual({
    all: true,
    origin: 'https://app.example.dev',
    user: 'tester',
    yes: true,
  });
});

test.each([
  { args: ['--origin', 'http://localhost:3000'], missing: 'the account name' },
  { args: ['--user', 'tester'], missing: 'the origin' },
])('it requires $missing', (row) => {
  const resolved = resolveArgs(QA_RESET_ARGS, parseArgs([...row.args]));

  expect(resolved.error?.errors).toPartiallyContain({ code: 'err:arg:required-option' });
});
