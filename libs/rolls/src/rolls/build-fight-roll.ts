import { formatID } from '../format-id';
import { buildRoll } from './build-roll';
import { pickSeed } from './pick-seed';

interface FightRoll {
  readonly sourceID: string;
  readonly skillID: string;
  readonly effectID: string;
  readonly targetID: string;
  readonly rollName: string;
}

export function buildFightRoll(seed: string, roll: FightRoll): string {
  const parts = [roll.sourceID, roll.skillID, roll.effectID, roll.targetID, roll.rollName].map(
    (value) => formatID(value),
  );

  return pickSeed(buildRoll(seed, `vers/fight-roll/v1|${parts.join('|')}`));
}
