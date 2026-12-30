import pRetry from 'p-retry';
import { runFlyctl } from '../utils/run-flyctl';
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
    // strands machines in the first place
    await pRetry(() => runFlyctl(['machine', 'destroy', '--force', machine.id, '-a', app]), {
      minTimeout: DESTROY_DELAY_MS,
      retries: DESTROY_RETRIES,
    });
  }
}
