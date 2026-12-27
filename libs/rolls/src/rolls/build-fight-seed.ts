import { formatID } from '../format-id';
import { buildRoll } from './build-roll';
import { pickSeed } from './pick-seed';

interface Place {
  readonly avatarID: string;
  readonly nodeID: string;
  readonly startNumber: number;
  readonly stageNumber: number;
}

export function buildFightSeed(nodeSeed: string, place: Place): string {
  if (
    ![place.startNumber, place.stageNumber].every(
      (value) => Number.isSafeInteger(value) && value >= 0,
    )
  ) {
    throw new TypeError('Invalid start or stage number');
  }

  const message = `vers/fight/v1|${formatID(place.avatarID)}|${formatID(place.nodeID)}|${place.startNumber}|${place.stageNumber}`;

  return pickSeed(buildRoll(nodeSeed, message));
}
