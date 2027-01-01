import type { TestRun } from './types';

interface Runs {
  readonly whole: TestRun;
  readonly patched: TestRun;
}

// With the guard out the code under test is broken, so a run can fail by chance before it reaches
// the assertion. Chance never turns that failure into a pass, or fails the run with the guard in.
export function shouldRetryGuard(fault: string | null, runs: Runs): boolean {
  return fault !== null && runs.whole.exitCode === 0 && runs.patched.exitCode !== 0;
}
