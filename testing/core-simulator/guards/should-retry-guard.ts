import { countTests } from './count-tests';
import type { Failure, TestRun } from './types';

interface Runs {
  readonly whole: TestRun;
  readonly patched: TestRun;
  readonly failure: Failure | null;
}

// With the guard out the code is broken, so a helper can throw by chance before the assertion. The
// guard design fails a build failure, a skip, an outside error or a timeout at once, and the run's,
// Bun's and each simulator wait's timeout all print "timed out".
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
    !patched.output.includes('timed out') &&
    countTests(patched, 'fail') === 1 &&
    countTests(patched, 'skip') === 0 &&
    countTests(patched, 'errors?') === 0
  );
}
