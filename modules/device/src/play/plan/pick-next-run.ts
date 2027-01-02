import type { OpenStageTap } from '@vers/rules';
import type { SavedPlay } from '../../types';
import { pickRunBreak } from './pick-run-break';

// What opens once no stage is open, with no tap: the run's next stage, or the run that repeats. Null
// when the avatar stands still.
export function pickNextRun(play: Pick<SavedPlay, 'core' | 'plan'>): OpenStageTap['run'] | null {
  if (!pickRunBreak(play.core)) {
    return play.plan?.repeats ?? null;
  }

  return play.plan?.atBreak === 'wait' ? null : { kind: 'next' };
}
