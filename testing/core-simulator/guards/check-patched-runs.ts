import { findGuardFault } from './find-guard-fault';
import { shouldRetryGuard } from './should-retry-guard';
import type { Guard, PatchedRun, TestRun } from './types';

const ATTEMPTS = 3;

interface Dependencies {
  readonly runPatched: () => Promise<PatchedRun>;
  readonly writeLog: (text: string) => void;
}

export async function checkPatchedRuns(
  guard: Guard,
  whole: TestRun,
  dependencies: Dependencies,
): Promise<string | null> {
  let fault: string | null = null;

  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const patched = await dependencies.runPatched();

    const runs = { whole, patched: patched.run, failure: patched.failure };

    fault = findGuardFault(guard, runs);

    if (fault === null) {
      return null;
    }

    dependencies.writeLog(`${guard.patch}: attempt ${attempt} with the guard out: ${fault}`);
    dependencies.writeLog(patched.stdout);
    dependencies.writeLog(patched.run.output);

    if (!shouldRetryGuard(runs)) {
      return fault;
    }
  }

  return fault;
}
