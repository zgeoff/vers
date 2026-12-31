import { match } from 'ts-pattern';
import { runFlyctl } from '../utils/run-flyctl';
import type { AlwaysOnAction } from './types';

export async function applyAlwaysOnActions(
  app: string,
  actions: ReadonlyArray<AlwaysOnAction>,
): Promise<void> {
  for (const action of actions) {
    await match(action)
      .with({ kind: 'start' }, (start) => runStart(app, start.machineID))
      .with({ kind: 'remove' }, (remove) => runRemove(app, remove.machineID))
      .exhaustive();
  }
}

async function runStart(app: string, machineID: string): Promise<void> {
  console.log(`${app} is always on — starting machine ${machineID}`);

  await runFlyctl(['machine', 'start', machineID, '-a', app]);
}

async function runRemove(app: string, machineID: string): Promise<void> {
  console.log(`${app} keeps one machine — removing machine ${machineID}`);

  // the stop lets requests in flight finish, which a forced destroy cuts off
  await runFlyctl(['machine', 'stop', machineID, '-a', app]);
  await runFlyctl(['machine', 'destroy', '--force', machineID, '-a', app]);
}
