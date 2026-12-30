import { isHealthyStarted } from './is-healthy-started';
import type { AppMachine } from './types';

export function findUnrecordedGreenSHA(
  machines: ReadonlyArray<AppMachine>,
  recordedSHA: string,
): string | null {
  const shas = new Set(
    machines.flatMap((machine) =>
      machine.gitSHA === null || machine.gitSHA === recordedSHA ? [] : [machine.gitSHA],
    ),
  );

  const healthy = [...shas].filter((sha) =>
    machines
      .filter((machine) => machine.gitSHA === sha)
      .every((machine) => isHealthyStarted(machine)),
  );

  return healthy.length === 1 ? (healthy[0] ?? null) : null;
}
