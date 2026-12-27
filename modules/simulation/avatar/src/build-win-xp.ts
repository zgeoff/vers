import { buildProgress } from './build-progress';
import { MAX_XP } from './constants';

export function buildWinXP(xp: number, killXP: number, difficulty: number): number {
  if (!Number.isSafeInteger(difficulty) || difficulty < 0) {
    throw new RangeError('Invalid node difficulty');
  }

  const total = buildProgress(xp, killXP).total;
  const bonus = 25 * Math.max(1, difficulty);

  return Math.min(MAX_XP, total + bonus) - xp;
}
