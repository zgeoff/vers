import type { ShownAvatar } from '@vers/device-contract';
import { pickCurrentRun } from '../../device/pick-current-run';
import type { FrameItem } from '../../device/types';
import { pickFightOutcome } from './pick-fight-outcome';
import type { RunOutcome } from './types';

// How the last fight ended, once the avatar stands still after it. A run that the player left has
// no outcome, and neither has one that a repeat or a fight in another tab follows.
export function pickRunOutcome(
  avatar: Pick<ShownAvatar, 'play' | 'summary'>,
  watched: FrameItem | null,
): RunOutcome | null {
  return watched?.closeID === avatar.play.tipEntryID && pickCurrentRun(avatar) === null
    ? pickFightOutcome(avatar, watched)
    : null;
}
