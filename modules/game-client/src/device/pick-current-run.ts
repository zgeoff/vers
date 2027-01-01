import type { ShownAvatar } from '@vers/device-contract';
import { z } from 'zod/mini';
import type { CurrentRun } from './types';

// The core belongs to the rules, and this is all that a screen reads of it. Only the core names the
// kind of the open fight, and the stage of an avatar that came from the server.
const coreSchema = z.object({
  openStage: z.object({ id: z.string(), activityID: z.string() }),
});

// Where the avatar fights: the open stage, or what its plan starts next. Null when it stands still.
export function pickCurrentRun(avatar: Pick<ShownAvatar, 'play'>): CurrentRun | null {
  const play = avatar.play;

  if (play.openStage !== null) {
    const stage = coreSchema.parse(play.core).openStage;
    const [nodeID = ''] = stage.id.split(':');

    return { nodeID, activityID: stage.activityID, stageID: stage.id };
  }

  const repeats = play.plan?.repeats;

  return repeats ? { nodeID: repeats.nodeID, activityID: repeats.activityID, stageID: null } : null;
}
