import { countTests } from './count-tests';
import type { Failure, TestRun } from './types';

interface Runs {
  readonly whole: TestRun;
  readonly patched: TestRun;
  readonly failure: Failure | null;
}

// With the guard out the code under test is broken, so the test can throw by chance in a helper
// before it reaches the assertion. A timeout of the run or of the test, a build failure, a skip or
// an error outside the test fails the guard at once, as the design of the guard check requires.
export function shouldRetryGuard(runs: Runs): boolean {
  const whole = runs.whole;
  const patched = runs.patched;

  return (
    whole.exitCode === 0 &&
    countTests(whole, 'pass') === 1 &&
    countTests(whole, 'skip') === 0 &&
    patched.exitCode !== null &&
    patched.exitCode !== 0 &&
    runs.failure === null &&
    !patched.output.includes('this test timed out') &&
    countTests(patched, 'fail') === 1 &&
    countTests(patched, 'skip') === 0 &&
    countTests(patched, 'errors?') === 0
  );
}
