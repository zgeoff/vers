import { planCutoverFinish } from './plan-cutover-finish';
import type { AppMachine } from './types';

// The SHA of the one group of machines, other than the recorded release's, that a half-done
// cutover would leave: every machine on it serving or idle, at least one serving.
export function findUnrecordedGreenSHA(
  machines: ReadonlyArray<AppMachine>,
  recordedSHA: string,
): string | null {
  const shas = new Set(
    machines.flatMap((machine) =>
      machine.gitSHA === null || machine.gitSHA === recordedSHA ? [] : [machine.gitSHA],
    ),
  );

  const candidates = [...shas].filter((sha) => planCutoverFinish(machines, sha).kind === 'finish');

  return candidates.length === 1 ? (candidates[0] ?? null) : null;
}
