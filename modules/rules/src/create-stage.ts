import { createStage as createFightStage } from '@vers/fight';
import type { Stage, StageInput, StageOptions } from '@vers/fight';
import { createEffects } from './effects.generated';

export function createStage(input: StageInput, options?: StageOptions): Stage {
  return createFightStage(createEffects(), input, options);
}
