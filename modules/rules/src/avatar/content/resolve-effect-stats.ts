import type { FightEffect } from '@vers/fight';
import { createEffects } from '../../effects.generated';

export function resolveEffectStats() {
  const effects: ReadonlyArray<FightEffect> = createEffects();

  return effects.flatMap((effect) => effect.stats);
}
