import { expect, test } from 'bun:test';
import { findGuardFault } from './find-guard-fault';

test.each([
  {
    name: 'nothing when the named assertion fails',
    whole: { exitCode: 0, output: ' 1 pass\n 38 filtered out\n 0 fail\n' },
    patched: { exitCode: 1, output: ' 0 pass\n 1 fail\n' },
    failure: { line: '  expect(paid).toBe(1);', error: 'error: expect(received).toBe(expected)' },
    fault: null,
  },
  {
    name: 'an argument of the assertion that throws',
    whole: { exitCode: 0, output: ' 1 pass\n 0 fail\n' },
    patched: { exitCode: 1, output: ' 0 pass\n 1 fail\n' },
    failure: { line: '  expect(paid).toBe(1);', error: 'AssertionError: false == true' },
    fault: 'the assertion never ran with the guard out: AssertionError: false == true',
  },
  {
    name: 'an error outside the test',
    whole: { exitCode: 0, output: ' 1 pass\n 0 fail\n' },
    patched: { exitCode: 1, output: ' 0 pass\n 1 fail\n 1 error\n' },
    failure: { line: '  expect(paid).toBe(1);', error: 'error: expect(received).toBe(expected)' },
    fault: 'more than the test went wrong with the guard out',
  },
  {
    name: 'a test that fails with the guard in place',
    whole: { exitCode: 1, output: ' 0 pass\n 1 fail\n' },
    patched: { exitCode: 1, output: ' 0 pass\n 1 fail\n' },
    failure: { line: '  expect(paid).toBe(1);', error: 'error: expect(received).toBe(expected)' },
    fault: 'the test must run and pass with the guard in place',
  },
  {
    name: 'a test that is skipped',
    whole: { exitCode: 0, output: ' 0 pass\n 1 skip\n 0 fail\n' },
    patched: { exitCode: 0, output: ' 0 pass\n 1 skip\n 0 fail\n' },
    failure: null,
    fault: 'the test must run and pass with the guard in place',
  },
  {
    name: 'a title that two tests match',
    whole: { exitCode: 0, output: ' 2 pass\n 0 fail\n' },
    patched: { exitCode: 1, output: ' 1 pass\n 1 fail\n' },
    failure: { line: '  expect(paid).toBe(1);', error: 'error: expect(received).toBe(expected)' },
    fault: 'the test must run and pass with the guard in place',
  },
  {
    name: 'a test that passes with the guard out',
    whole: { exitCode: 0, output: ' 1 pass\n 0 fail\n' },
    patched: { exitCode: 0, output: ' 1 pass\n 0 fail\n' },
    failure: null,
    fault: 'the test passes with the guard out',
  },
  {
    name: 'a run that is stopped',
    whole: { exitCode: 0, output: ' 1 pass\n 0 fail\n' },
    patched: { exitCode: null, output: '' },
    failure: null,
    fault: 'the test ran out of time with the guard out',
  },
  {
    name: 'a test that times out after the named assertion fails',
    whole: { exitCode: 0, output: ' 1 pass\n 0 fail\n' },
    patched: {
      exitCode: 1,
      output: '  ^ this test timed out after 5000ms.\n 0 pass\n 1 fail\n',
    },
    failure: { line: '  expect(paid).toBe(1);', error: 'error: expect(received).toBe(expected)' },
    fault: 'the test ran out of time with the guard out',
  },
  {
    name: 'a build that fails',
    whole: { exitCode: 0, output: ' 1 pass\n 0 fail\n' },
    patched: { exitCode: 1, output: "error: Cannot find module '@vers/play'\n" },
    failure: null,
    fault: 'the test failed with the guard out, but not at an assertion',
  },
  {
    name: 'a wait that fails before the assertion',
    whole: { exitCode: 0, output: ' 1 pass\n 0 fail\n' },
    patched: { exitCode: 1, output: ' 0 pass\n 1 fail\n' },
    failure: { line: '  await until(() => isPaid);', error: 'error: condition timed out' },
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
