import { toSettledResult } from '@zgeoff/std';
import pRetry from 'p-retry';
import { runFlyctl } from '../utils/run-flyctl';
import { readAppState } from './read-app-state';
import type { MachineSweepTarget } from './types';

const DESTROY_RETRIES = 4;
const DESTROY_DELAY_MS = 3000;

export async function applyMachineSweepActions(
  app: string,
  machines: ReadonlyArray<MachineSweepTarget>,
): Promise<void> {
  for (const machine of machines) {
    console.log(`sweeping stranded machine ${machine.id} (${machine.image ?? '-'})`);

    // the Machines API fails a call now and then with an HTTP/2 INTERNAL_ERROR, the fault that
    // strands machines in the first place, and may do so after the destroy took effect
    await pRetry(() => removeMachine(app, machine.id), {
      minTimeout: DESTROY_DELAY_MS,
      retries: DESTROY_RETRIES,
    });
  }
}

const GONE_STATES: ReadonlySet<string> = new Set(['destroying', 'destroyed']);

async function removeMachine(app: string, id: string): Promise<void> {
  const destroyResult = await toSettledResult(
    runFlyctl(['machine', 'destroy', '--force', id, '-a', app]),
  );

  if (destroyResult.status === 'fulfilled') {
    return;
  }

  const state = await readAppState(app);

  const machine = state.machines.find((candidate) => candidate.id === id);

  if (machine === undefined || GONE_STATES.has(machine.state)) {
    return;
  }

  throw destroyResult.reason;
}
