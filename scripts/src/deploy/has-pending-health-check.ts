import type { AppState } from './types';

// Fly reports a check as `warning` from the moment its machine starts until the check first
// passes; a check that runs and fails turns `critical`. A started machine with a `warning` check
// has just booted, such as one the proxy woke from auto-stop, and has not been judged yet.
export function hasPendingHealthCheck(state: AppState): boolean {
  return state.machines.some(
    (machine) =>
      machine.state === 'started' &&
      (machine.checks ?? []).some((check) => check.status === 'warning'),
  );
}
