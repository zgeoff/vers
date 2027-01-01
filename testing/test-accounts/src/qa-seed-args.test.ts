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
    [
      '--user',
      'tester',
      '--origin',
      'http://localhost:3000',
      '--level',
      '1',
      '--password',
      password,
    ],
    entry,
    { output },
  );

  expect(ran).toBeTrue();
  expect(received).toStrictEqual([password]);
});

test('it reports a negative level through the level parser', async () => {
  const output = { error: mock((_text: string) => {}), log: mock((_text: string) => {}) };
  const entry = define({ args: QA_SEED_ARGS, name: 'qa-seed', run: () => {} });

  const ran = await runCommandLine(
    ['--user', 'tester', '--origin', 'http://localhost:3000', '--level', '-2'],
    entry,
    { output },
  );

  expect(ran).toBeFalse();

  expect(output.error).toHaveBeenCalledExactlyOnceWith(
    `qa-seed: Invalid value for '--level': expected an integer of at least 1, got "-2"`,
  );
});

test('it seeds no runs, no two-factor and a generated password by default', () => {
  const resolved = resolveArgs(
    QA_SEED_ARGS,
    parseArgs(['--user', 'tester', '--origin', 'http://localhost:3000', '--level', '5']),
  );

  expect(resolved.error).toBeUndefined();

  expect({ ...resolved.values }).toStrictEqual({
    level: 5,
    origin: 'http://localhost:3000',
    runs: 0,
    'two-factor': false,
    user: 'tester',
    yes: false,
  });
});

test('it reads the origin, runs, two-factor, password and yes flags', () => {
  const resolved = resolveArgs(
    QA_SEED_ARGS,
    parseArgs([
      '--user',
      'tester',
      '--origin',
      'https://preview.example.dev',
      '--level',
      '1',
      '--runs',
      '3',
      '--two-factor',
      '--password',
      'correct horse',
      '--yes',
    ]),
  );

  expect({ ...resolved.values }).toStrictEqual({
    level: 1,
    origin: 'https://preview.example.dev',
    password: 'correct horse',
    runs: 3,
    'two-factor': true,
    user: 'tester',
    yes: true,
  });
});

test('it requires the account name', () => {
  const resolved = resolveArgs(
    QA_SEED_ARGS,
    parseArgs(['--origin', 'http://localhost:3000', '--level', '5']),
  );

  expect(resolved.error?.errors).toPartiallyContain({ code: 'err:arg:required-option' });
});

test('it requires the origin', () => {
  const resolved = resolveArgs(QA_SEED_ARGS, parseArgs(['--user', 'tester', '--level', '5']));

  expect(resolved.error?.errors).toPartiallyContain({ code: 'err:arg:required-option' });
});

test('it requires the avatar level', () => {
  const resolved = resolveArgs(
    QA_SEED_ARGS,
    parseArgs(['--user', 'tester', '--origin', 'http://localhost:3000']),
  );

  expect(resolved.error?.errors).toPartiallyContain({ code: 'err:arg:required-option' });
});

test('it rejects a level below 1', () => {
  const resolved = resolveArgs(
    QA_SEED_ARGS,
    parseArgs(['--user', 'tester', '--origin', 'http://localhost:3000', '--level', '0']),
  );

  expect(resolved.error?.errors).toPartiallyContain({
    message: `Invalid value for '--level': expected an integer of at least 1, got "0"`,
  });
});

test('it accepts zero runs', () => {
  const resolved = resolveArgs(
    QA_SEED_ARGS,
    parseArgs([
      '--user',
      'tester',
      '--origin',
      'http://localhost:3000',
      '--level',
      '1',
      '--runs',
      '0',
    ]),
  );

  expect(resolved.values.runs).toBe(0);
});

test('it rejects a fraction of a run', () => {
  const resolved = resolveArgs(
    QA_SEED_ARGS,
    parseArgs([
      '--user',
      'tester',
      '--origin',
      'http://localhost:3000',
      '--level',
      '1',
      '--runs',
      '1.5',
    ]),
  );

  expect(resolved.error?.errors).toPartiallyContain({
    message: `Invalid value for '--runs': expected an integer of at least 0, got "1.5"`,
  });
});
