import type { AlwaysOnAction, AppMachine, AppState, DeployTarget } from './types';

// flyctl keeps a fleet's machine count on every deploy, and leaves a machine that was stopped before
// the deploy stopped after it, so neither one machine nor a running one follows from fly.toml alone
export function planAlwaysOnActions(
  target: DeployTarget,
  state: AppState,
): ReadonlyArray<AlwaysOnAction> {
  // machines on different releases are a rollout in progress, or the sweep's to settle
  if (target.alwaysOn !== true || state.deployedSHA === null) {
    return [];
  }

  const [keep, ...extra] = state.machines.toSorted(
    (left, right) => rankMachine(left) - rankMachine(right),
  );

  if (keep === undefined) {
    return [];
  }

  return [
    ...(keep.state === 'started' ? [] : [{ kind: 'start' as const, machineID: keep.id }]),
    ...extra.flatMap((machine) => {
      const destroy = { kind: 'destroy' as const, machineID: machine.id };

      return machine.state === 'stopped' || machine.state === 'suspended'
        ? [destroy]
        : [{ kind: 'stop' as const, machineID: machine.id }, destroy];
    }),
  ];
}

function rankMachine(machine: AppMachine): number {
  if (machine.state !== 'started') {
    return 2;
  }

  const checks = machine.checks ?? [];

  return checks.length > 0 && checks.every((check) => check.status === 'passing') ? 0 : 1;
}
