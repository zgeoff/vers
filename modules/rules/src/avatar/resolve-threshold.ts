import type { Rules } from '../types';

// the XP at which a level starts, by the rules that play it
export function resolveThreshold(level: number, rules: Pick<Rules, 'createCore' | 'pickLevel'>) {
  const core = rules.createCore();
  let low = 0;
  let high = 1_000_000_000_000;

  while (low < high) {
    const xp = Math.floor((low + high) / 2);

    if (rules.pickLevel({ ...core, xp }) < level) {
      low = xp + 1;
    } else {
      high = xp;
    }
  }

  return rules.pickLevel({ ...core, xp: low }) === level ? low : undefined;
}
