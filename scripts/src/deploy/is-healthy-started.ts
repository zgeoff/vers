import type { AppMachine } from './types';

export function isHealthyStarted(machine: AppMachine): boolean {
  const checks = machine.checks ?? [];

  return (
    machine.state === 'started' &&
    checks.length > 0 &&
    checks.every((check) => check.status === 'passing')
  );
}
