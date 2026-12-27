import { createFight } from './create-fight';
import type { FightEffect, Stage, StageInput, StageOptions } from './types';

export function createStage(
  effects: ReadonlyArray<FightEffect>,
  input: StageInput,
  options?: StageOptions,
): Stage {
  return createFight(effects, input, options).stage;
}
