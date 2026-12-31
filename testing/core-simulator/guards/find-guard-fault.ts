import type { Guard, TestRun } from './types';

interface Runs {
  readonly whole: TestRun;
  readonly patched: TestRun;

  // the source line of the test file that failed with the guard out, and its error
  readonly failure: { readonly line: string; readonly error: string } | null;
}

export function findGuardFault(guard: Guard, runs: Runs): string | null {
  const whole = runs.whole;
  const patched = runs.patched;
  const failure = runs.failure;

  if (whole.exitCode !== 0 || countTests(whole, 'pass') !== 1 || countTests(whole, 'skip') !== 0) {
    return 'the test must run and pass with the guard in place';
  }

  if (patched.exitCode === null) {
    return 'the test ran out of time with the guard out';
  }

  if (patched.exitCode === 0) {
    return 'the test passes with the guard out';
  }

  if (failure === null || countTests(patched, 'fail') !== 1) {
    return 'the test failed with the guard out, but not at an assertion';
  }

  if (countTests(patched, 'skip') !== 0 || countTests(patched, 'errors?') !== 0) {
    return 'more than the test went wrong with the guard out';
  }

  if (!failure.line.includes(guard.assertion)) {
    return `another line failed with the guard out: ${failure.line.trim()}`;
  }

  // code inside the assertion's arguments can throw before the assertion runs
  if (!failure.error.startsWith('error: expect(')) {
    return `the assertion never ran with the guard out: ${failure.error}`;
  }

  return null;
}

function countTests(run: TestRun, outcome: 'errors?' | 'fail' | 'pass' | 'skip') {
  const summary = new RegExp(String.raw`^\s*(?<count>\d+) ${outcome}$`, 'mu').exec(run.output);

  return Number(summary?.groups?.['count'] ?? 0);
}
