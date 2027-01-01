import { buildTotalXP } from './build-total-xp';

const XP_THRESHOLD_BASE = 100;

export function buildProgress(xp: number, killXP = 0) {
  const total = buildTotalXP(xp, killXP);
  const levelsGained = Math.floor(Math.sqrt(Math.floor(total / XP_THRESHOLD_BASE)));

  return {
    total,
    level: levelsGained + 1,
    intoLevel: total - XP_THRESHOLD_BASE * levelsGained ** 2,
  };
}
