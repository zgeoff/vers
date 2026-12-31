import type { StageOutcome } from '@vers/fight';
import { getNodeDifficulty } from '../map/get-node-difficulty';
import type { ContentDocument, OpenStage } from '../types';
import { pickStageXP } from './pick-stage-xp';

export function pickStagePay(
  _content: ContentDocument,
  stage: OpenStage,
  xp: number,
  outcome: StageOutcome,
) {
  return {
    xp: pickStageXP(xp, getNodeDifficulty(stage.place.nodeID), outcome),
    chargedMs: outcome.atMs,
    drops: outcome.total.drops,
    marks: stage.marks,
    figures: outcome.total.figures,
  };
}
