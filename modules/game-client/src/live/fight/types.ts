import type { AskedRun } from '../../device/types';
import type { FightOutcome } from '../../fight';

export interface RunOutcome extends AskedRun, Pick<FightOutcome, 'ending' | 'kind'> {
  // null once the device has dropped the fight, and the reward says it
  readonly xp: number | null;
  readonly entryID: string;

  // the device drops a fight that the player has seen once it is paid
  readonly state: 'lost' | 'paid' | 'stored' | 'unsent';
}
