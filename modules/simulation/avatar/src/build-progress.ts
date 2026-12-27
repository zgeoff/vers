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

export function buildHalfwayXP(level: 1 | 100) {
  const start = XP_THRESHOLD_BASE * (level - 1) ** 2;
  const next = XP_THRESHOLD_BASE * level ** 2;

  return (start + next) / 2;
}
