import { expect, mock, test } from 'bun:test';
import { runCommandLine } from '@vers/scripts';
import { define, parseArgs, resolveArgs } from 'gunshi';
import { QA_SEED_ARGS } from './qa-seed-args';

test.each(['-correct-horse', '--'])('it reads the password %s', async (password) => {
  const received: Array<unknown> = [];
  const output = { error: mock((_text: string) => {}), log: mock((_text: string) => {}) };

  const entry = define({
    args: QA_SEED_ARGS,
    name: 'qa-seed',
    run: (ctx) => {
      received.push(ctx.values.password);
    },
  });

  const ran = await runCommandLine(
    ['--user', 'tester', '--origin', 'http://localhost:3000', '--password', password],
    entry,
    { output },
  );

  expect(ran).toBeTrue();
  expect(received).toStrictEqual([password]);
});

test('it seeds no two-factor and a generated password by default', () => {
  const resolved = resolveArgs(
    QA_SEED_ARGS,
    parseArgs(['--user', 'tester', '--origin', 'http://localhost:3000']),
  );

  expect(resolved.error).toBeUndefined();

  expect({ ...resolved.values }).toStrictEqual({
    origin: 'http://localhost:3000',
    'two-factor': false,
    user: 'tester',
    yes: false,
  });
});

test('it reads the origin, two-factor, password and yes flags', () => {
  const resolved = resolveArgs(
    QA_SEED_ARGS,
    parseArgs([
      '--user',
      'tester',
      '--origin',
      'https://preview.example.dev',
      '--two-factor',
      '--password',
      'correct horse',
      '--yes',
    ]),
  );

  expect({ ...resolved.values }).toStrictEqual({
    origin: 'https://preview.example.dev',
    password: 'correct horse',
    'two-factor': true,
    user: 'tester',
    yes: true,
  });
});

test.each([
  { args: ['--origin', 'http://localhost:3000'], missing: 'the account name' },
  { args: ['--user', 'tester'], missing: 'the origin' },
])('it requires $missing', (row) => {
  const resolved = resolveArgs(QA_SEED_ARGS, parseArgs([...row.args]));

  expect(resolved.error?.errors).toPartiallyContain({ code: 'err:arg:required-option' });
});
