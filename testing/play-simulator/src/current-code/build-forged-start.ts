import { match } from 'ts-pattern';
import type { StartTrick } from '../types';
import type { ForgeableStart } from './start-body-schema';

export function buildForgedStart(
  start: Readonly<ForgeableStart>,
  trick: StartTrick,
  nextFightID: string | undefined,
): ForgeableStart | undefined {
  return match(trick)
    .with('change-enemy', () => ({ ...start, startHash: 'f'.repeat(64) }))
    .with('change-luck', () => ({ ...start, seed: 'f'.repeat(32) }))
    .with('claim-more-strength', () => ({
      ...start,
      buildSnapshot: { ...start.buildSnapshot, xp: start.buildSnapshot.xp + 1000 },
    }))
    .with('follow-next-fight', () =>
      nextFightID === undefined ? undefined : { ...start, predecessorActivityID: nextFightID },
    )
    .exhaustive();
}
