import type { ShownAvatar } from '@vers/device-contract';
import { match } from 'ts-pattern';
import { pickCurrentRun } from '../../device/pick-current-run';
import type { FrameItem } from '../../device/types';
import type { RunOutcome } from './types';

// How the fight of this frame ended, or null while it goes on or when the player left it.
export function pickFightOutcome(
  avatar: Pick<ShownAvatar, 'play' | 'summary'>,
  shown: FrameItem | null,
): RunOutcome | null {
  if (shown === null || shown.end === 'running' || shown.closeID === null) {
    return null;
  }

  const close = avatar.summary.closes.find((closed) => closed.entryID === shown.closeID);
  const [nodeID = ''] = shown.stageID.split(':');

  // the last frame can come before the save that closes the fight
  const isStillOpen = pickCurrentRun(avatar)?.stageID === shown.stageID;

  return {
    kind: match(shown.cause)
      .with(null, () => 'cleared' as const)
      .with('death', () => 'fell' as const)
      .with('event-limit', 'time-limit', () => 'stopped' as const)
      .exhaustive(),
    ending: shown.frame.encounter.win ?? shown.frame.encounter.progress,
    nodeID,
    activityID: shown.activityID,
    xp: close?.xp ?? null,
    entryID: shown.closeID,
    state: close?.state ?? (isStillOpen ? 'unsent' : 'paid'),
  };
}
