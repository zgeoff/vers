import { expect, test } from 'bun:test';
import { checkPatchedRuns } from './check-patched-runs';
import type { PatchedRun } from './types';

function setupTest() {
  const runs: Array<PatchedRun> = [];
  const logs: Array<string> = [];
  let calls = 0;

  const dependencies = {
    runPatched: () => {
      const run = runs[calls];

      calls += 1;

      return Promise.resolve(
        run ?? { run: { exitCode: 0, output: '' }, stdout: '', failure: null },
      );
    },
    writeLog: (text: string) => {
      logs.push(text);
    },
  };

  return { dependencies, runs, logs, calls: () => calls };
}

test('it proves a guard whose test reaches its assertion after a chance failure', async () => {
  const guard = { patch: 'leave', file: 'a.test.ts', test: 'it leaves', assertion: 'expect(a)' };
  const whole = { exitCode: 0, output: ' 1 pass\n 0 fail\n' };
  const ctx = setupTest();

  ctx.runs.push(
    { run: { exitCode: 1, output: ' 0 pass\n 1 fail\n' }, stdout: 'a service log', failure: null },
    {
      run: { exitCode: 1, output: ' 0 pass\n 1 fail\n' },
      stdout: '',
      failure: { line: '  expect(a).toBe(1);', error: 'error: expect(received).toBe(expected)' },
    },
  );

  const fault = await checkPatchedRuns(guard, whole, ctx.dependencies);

  expect({ fault, calls: ctx.calls(), logs: ctx.logs }).toStrictEqual({
    fault: null,
    calls: 2,
    logs: [
      'leave: attempt 1 with the guard out: the test failed with the guard out, but not at an assertion',
      'a service log',
      ' 0 pass\n 1 fail\n',
    ],
  });
});

test('it fails a guard whose test never reaches its assertion in three runs', async () => {
  const guard = { patch: 'leave', file: 'a.test.ts', test: 'it leaves', assertion: 'expect(a)' };
  const whole = { exitCode: 0, output: ' 1 pass\n 0 fail\n' };

  const chance = {
    run: { exitCode: 1, output: ' 0 pass\n 1 fail\n' },
    stdout: 'log',
    failure: null,
  };

  const ctx = setupTest();

  ctx.runs.push(chance, chance, chance, chance);

  const fault = await checkPatchedRuns(guard, whole, ctx.dependencies);

  expect({ fault, calls: ctx.calls(), logs: ctx.logs }).toStrictEqual({
    fault: 'the test failed with the guard out, but not at an assertion',
    calls: 3,
    logs: [1, 2, 3].flatMap((attempt) => [
      `leave: attempt ${attempt} with the guard out: the test failed with the guard out, but not at an assertion`,
      'log',
      ' 0 pass\n 1 fail\n',
    ]),
  });
});

test('it fails a guard at once when its test times out with the guard out', async () => {
  const guard = { patch: 'leave', file: 'a.test.ts', test: 'it leaves', assertion: 'expect(a)' };
  const whole = { exitCode: 0, output: ' 1 pass\n 0 fail\n' };
  const ctx = setupTest();

  ctx.runs.push(
    { run: { exitCode: null, output: '' }, stdout: '', failure: null },
    {
      run: { exitCode: 1, output: ' 0 pass\n 1 fail\n' },
      stdout: '',
      failure: { line: '  expect(a).toBe(1);', error: 'error: expect(received).toBe(expected)' },
    },
  );

  const fault = await checkPatchedRuns(guard, whole, ctx.dependencies);

  expect({ fault, calls: ctx.calls() }).toStrictEqual({
    fault: 'the test ran out of time with the guard out',
    calls: 1,
  });
});
