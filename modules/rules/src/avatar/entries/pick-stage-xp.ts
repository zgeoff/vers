import type { StageOutcome } from '@vers/fight';
import { buildDefeatXP } from '../build-defeat-xp';
import { buildTotalXP } from '../build-total-xp';
import { buildWinXP } from '../build-win-xp';
import { MAX_XP } from '../constants';

export function pickStageXP(xp: number, difficulty: number, outcome: StageOutcome) {
  const gained = outcome.total.xp;

  if (outcome.end === 'won') {
    return buildWinXP(xp, gained, difficulty);
  }

  if (outcome.end === 'defeated') {
    return buildDefeatXP(xp, gained);
  }

  return Math.min(MAX_XP, buildTotalXP(xp, gained)) - xp;
}
