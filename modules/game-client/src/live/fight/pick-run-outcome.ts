import type { ShownAvatar } from '@vers/device-contract';
import { pickCurrentRun } from '../../device/pick-current-run';
import type { FrameItem } from '../../device/types';

export interface RunOutcome {
  readonly kind: 'cleared' | 'fell';
  readonly nodeID: string;

  // null once the device has dropped the fight, and the reward says it
  readonly xp: number | null;
  readonly entryID: string;

  // the device drops a fight that the player has seen once it is paid
  readonly state: 'lost' | 'paid' | 'stored' | 'unsent';
}

// How the last fight ended, once the avatar stands still after it. A run that the player left has
// no outcome, and neither has one that a repeat or a fight in another tab follows.
export function pickRunOutcome(
  avatar: Pick<ShownAvatar, 'play' | 'summary'>,
  watched: FrameItem | null,
): RunOutcome | null {
  if (
    watched === null ||
    watched.end === 'running' ||
    watched.closeID === null ||
    watched.closeID !== avatar.play.tipEntryID ||
    pickCurrentRun(avatar) !== null
  ) {
    return null;
  }

  const close = avatar.summary.closes.find((closed) => closed.entryID === watched.closeID);
  const [nodeID = ''] = watched.stageID.split(':');

  return {
    kind: watched.end === 'won' ? 'cleared' : 'fell',
    nodeID,
    xp: close?.xp ?? null,
    entryID: watched.closeID,
    state: close?.state ?? 'paid',
  };
}
