import pRetry from 'p-retry';
import { runFlyctl } from '../utils/run-flyctl';
import { applyMachineSweepActions } from './apply-machine-sweep-actions';
import type { MachineSweepTarget } from './types';

const UNCORDON_RETRIES = 4;
const UNCORDON_DELAY_MS = 3000;

interface CutoverFinish {
  readonly green: ReadonlyArray<string>;
  readonly blue: ReadonlyArray<MachineSweepTarget>;
}

export async function applyCutoverFinish(app: string, finish: CutoverFinish): Promise<void> {
  // Fly reports no cordon state, so green is uncordoned whether or not flyctl got that far: a
  // destroyed blue fleet beside a cordoned green one would leave nothing routable
  for (const id of finish.green) {
    console.log(`uncordoning green machine ${id}`);

    await pRetry(() => runFlyctl(['machine', 'uncordon', id, '-a', app]), {
      minTimeout: UNCORDON_DELAY_MS,
      retries: UNCORDON_RETRIES,
    });
  }

  await applyMachineSweepActions(app, finish.blue);
}
