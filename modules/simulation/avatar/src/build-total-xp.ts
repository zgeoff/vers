import { MAX_XP } from './constants';

export function buildTotalXP(xp: number, killXP: number): number {
  if (!Number.isSafeInteger(xp) || xp < 0 || xp > MAX_XP) {
    throw new RangeError('Invalid avatar XP');
  }

  if (!Number.isSafeInteger(killXP) || killXP < 0) {
    throw new RangeError('Invalid kill XP');
  }

  return xp + Math.min(killXP, MAX_XP - xp);
}
