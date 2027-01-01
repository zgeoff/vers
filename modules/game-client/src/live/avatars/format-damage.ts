import { formatAmount } from '../items/format-amount';
import type { Build } from './types';

// What each use of the skill rolls between, with the damage that the lines add. No hit deals less
// than nothing.
export function formatDamage(
  skill: Pick<Build['skills'][number], 'leastMilli' | 'mostMilli'>,
  addedMilli: number,
): string {
  const least = formatAmount(Math.max(0, skill.leastMilli + addedMilli), 'points');
  const most = formatAmount(Math.max(0, skill.mostMilli + addedMilli), 'points');

  return least === most ? least : `${least} to ${most}`;
}
