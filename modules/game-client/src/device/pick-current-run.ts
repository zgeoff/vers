import type { ShownAvatar } from '@vers/device-contract';
import { isRecord } from '@zgeoff/std';
import type { CurrentRun } from './types';

// Where the avatar fights: the open stage, or what its plan starts next. Null when it stands still.
export function pickCurrentRun(avatar: Pick<ShownAvatar, 'play'>): CurrentRun | null {
  const play = avatar.play;
  const stageID = play.openStage ? (play.openStage.stageID ?? pickStageID(play.core)) : null;

  if (stageID !== null) {
    const [nodeID = ''] = stageID.split(':');

    return { nodeID, stageID };
  }

  return play.plan?.repeats ? { nodeID: play.plan.repeats.nodeID, stageID: null } : null;
}

// an avatar that came from the server names its open stage in its core alone
function pickStageID(core: unknown): string | null {
  const stage = isRecord(core) ? core['openStage'] : null;
  const stageID = isRecord(stage) ? stage['id'] : null;

  return typeof stageID === 'string' ? stageID : null;
}
