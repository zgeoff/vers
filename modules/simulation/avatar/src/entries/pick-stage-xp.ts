import type { StageOutcome } from '@vers/fight';
import { buildDefeatXP } from '../build-defeat-xp';
import { buildTotalXP } from '../build-total-xp';
import { buildWinXP } from '../build-win-xp';
import { MAX_XP } from '../constants';

export function pickStageXP(xp: number, difficulty: number, outcome: StageOutcome) {
  const tally = outcome.end === 'running' ? outcome.atLastWave : outcome.total;

  if (outcome.end === 'won') {
    return buildWinXP(xp, tally.xp, difficulty);
  }

  if (outcome.end === 'defeated') {
    return buildDefeatXP(xp, tally.xp);
  }

  return Math.min(MAX_XP, buildTotalXP(xp, tally.xp)) - xp;
}
