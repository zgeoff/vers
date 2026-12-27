import { MAX_XP } from './constants';

const XP_THRESHOLD_BASE = 100;

export function buildProgress(xp: number, killXP = 0) {
  if (!Number.isSafeInteger(xp) || xp < 0 || xp > MAX_XP) {
    throw new RangeError('Invalid avatar XP');
  }

  if (!Number.isSafeInteger(killXP) || killXP < 0) {
    throw new RangeError('Invalid kill XP');
  }

  const total = xp + Math.min(killXP, MAX_XP - xp);
  const levelsGained = Math.floor(Math.sqrt(Math.floor(total / XP_THRESHOLD_BASE)));

  return {
    total,
    level: levelsGained + 1,
    intoLevel: total - XP_THRESHOLD_BASE * levelsGained ** 2,
  };
}
