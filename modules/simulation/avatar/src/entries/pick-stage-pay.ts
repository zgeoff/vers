import type { StageOutcome } from '@vers/fight';
import { buildDefeatXP } from '../build-defeat-xp';
import { buildTotalXP } from '../build-total-xp';
import { buildWinXP } from '../build-win-xp';
import { MAX_XP } from '../constants';
import { getDifficulty } from '../map/get-difficulty';
import type { ContentDocument, OpenStage } from '../types';

export function pickStagePay(
  _content: ContentDocument,
  stage: OpenStage,
  xp: number,
  outcome: StageOutcome,
) {
  const tally = outcome.end === 'running' ? outcome.atLastWave : outcome.total;

  const pay = {
    chargedMs: outcome.atMs,
    drops: tally.drops,
    marks: stage.marks,
    figures: tally.figures,
  };

  if (outcome.end === 'won') {
    return { ...pay, xp: buildWinXP(xp, tally.xp, getDifficulty(stage.place.nodeID)) };
  }

  if (outcome.end === 'defeated') {
    return { ...pay, xp: buildDefeatXP(xp, tally.xp) };
  }

  return { ...pay, xp: Math.min(MAX_XP, buildTotalXP(xp, tally.xp)) - xp };
}
