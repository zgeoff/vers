import type { StageOutcome } from '@vers/fight';
import { getDifficulty } from '../map/get-difficulty';
import type { ContentDocument, OpenStage } from '../types';
import { pickStageXP } from './pick-stage-xp';

export function pickStagePay(
  _content: ContentDocument,
  stage: OpenStage,
  xp: number,
  outcome: StageOutcome,
) {
  const tally = outcome.end === 'running' ? outcome.atLastWave : outcome.total;

  return {
    xp: pickStageXP(xp, getDifficulty(stage.place.nodeID), outcome),
    chargedMs: outcome.atMs,
    drops: tally.drops,
    marks: stage.marks,
    figures: tally.figures,
  };
}
