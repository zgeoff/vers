import { match } from 'ts-pattern';
import { runFlyctl } from '../utils/run-flyctl';
import type { MachineCountAction } from './types';

export async function applyMachineCountActions(
  app: string,
  actions: ReadonlyArray<MachineCountAction>,
): Promise<void> {
  for (const action of actions) {
    await match(action)
      .with({ kind: 'start' }, (start) => runStart(app, start.machineID))
      .with({ kind: 'stop' }, (stop) => runStop(app, stop.machineID))
      .with({ kind: 'destroy' }, (destroy) => runDestroy(app, destroy.machineID))
      .exhaustive();
  }
}

async function runStart(app: string, machineID: string): Promise<void> {
  console.log(`${app} keeps one machine — starting machine ${machineID}`);

  // without the wait, flyctl exits 0 before it knows whether the machine boots
  await runFlyctl(['machine', 'start', machineID, '-a', app, '--wait']);
}

async function runStop(app: string, machineID: string): Promise<void> {
  console.log(`${app} keeps one machine — stopping machine ${machineID}`);

  // without the wait, flyctl exits while the machine still finishes its requests
  await runFlyctl(['machine', 'stop', machineID, '-a', app, '--wait-timeout', '30s']);
}

async function runDestroy(app: string, machineID: string): Promise<void> {
  console.log(`${app} keeps one machine — destroying machine ${machineID}`);

  await runFlyctl(['machine', 'destroy', '--force', machineID, '-a', app]);
}
