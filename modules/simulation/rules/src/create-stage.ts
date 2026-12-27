import { createStage as createFightStage } from '@vers/fight';
import type { Stage, StageInput } from '@vers/fight';
import { createEffects } from './effects.generated';

export function createStage(input: StageInput): Stage {
  return createFightStage(createEffects(), input);
}
