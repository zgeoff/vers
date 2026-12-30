import type { Guard, TestRun } from './types';

interface Runs {
  readonly whole: TestRun;
  readonly patched: TestRun;

  // the source line of the test file that failed with the guard out
  readonly failedLine: string | null;
}

// Says why the runs don't prove the guard, or null when they do.
export function findGuardFault(guard: Guard, runs: Runs): string | null {
  const whole = runs.whole;
  const failedLine = runs.failedLine;

  if (whole.exitCode !== 0 || countTests(whole, 'pass') !== 1 || countTests(whole, 'skip') !== 0) {
    return 'the test must run and pass with the guard in place';
  }

  if (runs.patched.exitCode === null) {
    return 'the test ran out of time with the guard out';
  }

  if (runs.patched.exitCode === 0) {
    return 'the test passes with the guard out';
  }

  if (failedLine === null) {
    return 'the test failed with the guard out, but not at an assertion';
  }

  if (!failedLine.includes(guard.assertion)) {
    return `another line failed with the guard out: ${failedLine.trim()}`;
  }

  return null;
}

function countTests(run: TestRun, outcome: 'pass' | 'skip') {
  const summary = new RegExp(String.raw`^\s*(?<count>\d+) ${outcome}$`, 'mu').exec(run.output);

  return Number(summary?.groups?.['count'] ?? 0);
}
