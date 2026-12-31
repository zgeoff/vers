import type { ShownAvatar } from '@vers/device-contract';
import type { CurrentRun } from './types';

// Where the avatar fights: the open stage, or what its plan starts next. Null when it stands still.
export function pickCurrentRun(avatar: Pick<ShownAvatar, 'play'>): CurrentRun | null {
  const play = avatar.play;
  const stageID = play.openStage?.stageID;

  if (stageID !== undefined) {
    const [nodeID = ''] = stageID.split(':');

    return { nodeID, stageID };
  }

  return play.plan?.repeats ? { nodeID: play.plan.repeats.nodeID, stageID: null } : null;
}
