import type { StageInput } from '@vers/fight';
import { createStage } from './create-stage';

export function runFightSample(input: StageInput) {
  const stage = createStage(input);
  const steps = stage.advance(input.maximumMs);

  return { steps, outcome: stage.readOutcome() };
}
