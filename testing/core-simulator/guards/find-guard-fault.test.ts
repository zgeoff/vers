import { expect, test } from 'bun:test';
import { findGuardFault } from './find-guard-fault';

test.each([
  {
    name: 'nothing when the named assertion fails',
    whole: { exitCode: 0, output: ' 1 pass\n 38 filtered out\n 0 fail\n' },
    patched: { exitCode: 1, output: ' 0 pass\n 1 fail\n' },
    failedLine: '  expect(paid).toBe(1);',
    fault: null,
  },
  {
    name: 'a test that fails with the guard in place',
    whole: { exitCode: 1, output: ' 0 pass\n 1 fail\n' },
    patched: { exitCode: 1, output: ' 0 pass\n 1 fail\n' },
    failedLine: '  expect(paid).toBe(1);',
    fault: 'the test must run and pass with the guard in place',
  },
  {
    name: 'a test that is skipped',
    whole: { exitCode: 0, output: ' 0 pass\n 1 skip\n 0 fail\n' },
    patched: { exitCode: 0, output: ' 0 pass\n 1 skip\n 0 fail\n' },
    failedLine: null,
    fault: 'the test must run and pass with the guard in place',
  },
  {
    name: 'a title that two tests match',
    whole: { exitCode: 0, output: ' 2 pass\n 0 fail\n' },
    patched: { exitCode: 1, output: ' 1 pass\n 1 fail\n' },
    failedLine: '  expect(paid).toBe(1);',
    fault: 'the test must run and pass with the guard in place',
  },
  {
    name: 'a test that passes with the guard out',
    whole: { exitCode: 0, output: ' 1 pass\n 0 fail\n' },
    patched: { exitCode: 0, output: ' 1 pass\n 0 fail\n' },
    failedLine: null,
    fault: 'the test passes with the guard out',
  },
  {
    name: 'a run that is stopped',
    whole: { exitCode: 0, output: ' 1 pass\n 0 fail\n' },
    patched: { exitCode: null, output: '' },
    failedLine: null,
    fault: 'the test ran out of time with the guard out',
  },
  {
    name: 'a build that fails',
    whole: { exitCode: 0, output: ' 1 pass\n 0 fail\n' },
    patched: { exitCode: 1, output: "error: Cannot find module '@vers/play'\n" },
    failedLine: null,
    fault: 'the test failed with the guard out, but not at an assertion',
  },
  {
    name: 'a wait that fails before the assertion',
    whole: { exitCode: 0, output: ' 1 pass\n 0 fail\n' },
    patched: { exitCode: 1, output: ' 0 pass\n 1 fail\n' },
    failedLine: '  await until(() => isPaid);',
    fault: 'another line failed with the guard out: await until(() => isPaid);',
  },
])('it reports $name', (row) => {
  const guard = {
    patch: 'order',
    file: 'situations/pay.test.ts',
    test: 'it pays in order',
    assertion: 'expect(paid).toBe(1)',
  };

  const fault = findGuardFault(guard, row);

  expect(fault).toBe(row.fault);
});
