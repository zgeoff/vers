import { expect, test } from 'bun:test';
import { shouldRetryGuard } from './should-retry-guard';

test.each([
  {
    name: 'retries a run that failed before the assertion with the guard out',
    fault: 'the test failed with the guard out, but not at an assertion',
    whole: { exitCode: 0, output: ' 1 pass\n 0 fail\n' },
    patched: { exitCode: 1, output: ' 0 pass\n 1 fail\n' },
    retry: true,
  },
  {
    name: 'retries a run that ran out of time with the guard out',
    fault: 'the test ran out of time with the guard out',
    whole: { exitCode: 0, output: ' 1 pass\n 0 fail\n' },
    patched: { exitCode: null, output: '' },
    retry: true,
  },
  {
    name: 'keeps a verdict that found no fault',
    fault: null,
    whole: { exitCode: 0, output: ' 1 pass\n 0 fail\n' },
    patched: { exitCode: 1, output: ' 0 pass\n 1 fail\n' },
    retry: false,
  },
  {
    name: 'keeps a test that passes with the guard out',
    fault: 'the test passes with the guard out',
    whole: { exitCode: 0, output: ' 1 pass\n 0 fail\n' },
    patched: { exitCode: 0, output: ' 1 pass\n 0 fail\n' },
    retry: false,
  },
  {
    name: 'keeps a test that fails with the guard in place',
    fault: 'the test must run and pass with the guard in place',
    whole: { exitCode: 1, output: ' 0 pass\n 1 fail\n' },
    patched: { exitCode: 1, output: ' 0 pass\n 1 fail\n' },
    retry: false,
  },
])('it $name', (row) => {
  expect(shouldRetryGuard(row.fault, { whole: row.whole, patched: row.patched })).toBe(row.retry);
});
