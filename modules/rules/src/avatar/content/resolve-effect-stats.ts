import { createEffects } from '../../effects.generated';

export function resolveEffectStats() {
  return createEffects().flatMap((effect) => effect.stats);
}
