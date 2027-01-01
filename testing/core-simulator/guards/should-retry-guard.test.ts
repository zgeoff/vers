import { expect, test } from 'bun:test';
import { shouldRetryGuard } from './should-retry-guard';

test.each([
  {
    name: 'retries a test that threw in a helper with the guard out',
    whole: { exitCode: 0, output: ' 1 pass\n 0 fail\n' },
    patched: { exitCode: 1, output: ' 0 pass\n 1 fail\n' },
    failure: null,
    retry: true,
  },
  {
    name: 'keeps a test that failed at a line of its own',
    whole: { exitCode: 0, output: ' 1 pass\n 0 fail\n' },
    patched: { exitCode: 1, output: ' 0 pass\n 1 fail\n' },
    failure: { line: '  expect(paid).toBe(1);', error: 'error: expect(received).toBe(expected)' },
    retry: false,
  },
  {
    name: 'keeps a run that ran out of time with the guard out',
    whole: { exitCode: 0, output: ' 1 pass\n 0 fail\n' },
    patched: { exitCode: null, output: '' },
    failure: null,
    retry: false,
  },
  {
    name: 'keeps a test that ran out of time with the guard out',
    whole: { exitCode: 0, output: ' 1 pass\n 0 fail\n' },
    patched: {
      exitCode: 1,
      output:
        '(fail) it leaves [5001.13ms]\n  ^ this test timed out after 5000ms.\n\n 0 pass\n 1 fail\n',
    },
    failure: null,
    retry: false,
  },
  {
    name: 'keeps a test whose wait for a condition timed out with the guard out',
    whole: { exitCode: 0, output: ' 1 pass\n 0 fail\n' },
    patched: {
      exitCode: 1,
      output:
        'error: condition timed out\n      at until (/repo/testing/core-simulator/with-device.ts:83:13)\n(fail) it leaves [1502.40ms]\n\n 0 pass\n 1 fail\n',
    },
    failure: null,
    retry: false,
  },
  {
    name: 'keeps a call that timed out with the guard out',
    whole: { exitCode: 0, output: ' 1 pass\n 0 fail\n' },
    patched: {
      exitCode: 1,
      output: 'TimeoutError: The call timed out\n(fail) it leaves [40.10ms]\n\n 0 pass\n 1 fail\n',
    },
    failure: null,
    retry: false,
  },
  {
    name: 'keeps a run that failed to build with the guard out',
    whole: { exitCode: 0, output: ' 1 pass\n 0 fail\n' },
    patched: { exitCode: 1, output: 'error: Cannot find module\n' },
    failure: null,
    retry: false,
  },
  {
    name: 'keeps a run with a skip beside the failure',
    whole: { exitCode: 0, output: ' 1 pass\n 0 fail\n' },
    patched: { exitCode: 1, output: ' 0 pass\n 1 skip\n 1 fail\n' },
    failure: null,
    retry: false,
  },
  {
    name: 'keeps a run with an error outside the test',
    whole: { exitCode: 0, output: ' 1 pass\n 0 fail\n' },
    patched: { exitCode: 1, output: ' 0 pass\n 1 fail\n 1 error\n' },
    failure: null,
    retry: false,
  },
  {
    name: 'keeps a test that passes with the guard out',
    whole: { exitCode: 0, output: ' 1 pass\n 0 fail\n' },
    patched: { exitCode: 0, output: ' 1 pass\n 0 fail\n' },
    failure: null,
    retry: false,
  },
  {
    name: 'keeps a test that is skipped with the guard in place',
    whole: { exitCode: 0, output: ' 0 pass\n 1 skip\n 0 fail\n' },
    patched: { exitCode: 1, output: ' 0 pass\n 1 fail\n' },
    failure: null,
    retry: false,
  },
  {
    name: 'keeps a test that fails with the guard in place',
    whole: { exitCode: 1, output: ' 0 pass\n 1 fail\n' },
    patched: { exitCode: 1, output: ' 0 pass\n 1 fail\n' },
    failure: null,
    retry: false,
  },
])('it $name', (row) => {
  expect(shouldRetryGuard({ whole: row.whole, patched: row.patched, failure: row.failure })).toBe(
    row.retry,
  );
});
