import pRetry from 'p-retry';
import { runFlyctl } from '../utils/run-flyctl';
import { applyMachineSweepActions } from './apply-machine-sweep-actions';
import type { MachineSweepTarget } from './types';

// flyctl's own bluegreen waits this long between cordoning blue and stopping it
const DRAIN_MS = 10_000;

interface CutoverFinish {
  readonly green: ReadonlyArray<string>;
  readonly blue: ReadonlyArray<MachineSweepTarget>;
}

export async function applyCutoverFinish(app: string, finish: CutoverFinish): Promise<void> {
  // Fly reports no cordon state, so both moves run whether or not flyctl got that far: blue is
  // destroyed only once green takes requests and blue takes none
  for (const id of finish.green) {
    console.log(`uncordoning green machine ${id}`);

    await writeRouting(app, id, 'uncordon');
  }

  for (const machine of finish.blue) {
    console.log(`cordoning blue machine ${machine.id}`);

    await writeRouting(app, machine.id, 'cordon');
  }

  await Bun.sleep(DRAIN_MS);

  await applyMachineSweepActions(app, finish.blue);
}

const ROUTING_RETRIES = 2;
const ROUTING_DELAY_MS = 2000;

async function writeRouting(app: string, id: string, move: 'cordon' | 'uncordon'): Promise<void> {
  await pRetry(() => runFlyctl(['machine', move, id, '-a', app]), {
    factor: 1,
    minTimeout: ROUTING_DELAY_MS,
    retries: ROUTING_RETRIES,
  });
}
