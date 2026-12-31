import type { LostPlay, UnsentFight } from '../types';

export function countLost(
  fights: ReadonlyArray<UnsentFight>,
  storedIDs: ReadonlyArray<string> = [],
): LostPlay {
  const stored = new Set(storedIDs);

  const lost = fights.filter((fight) => !stored.has(fight.entryID));

  return {
    fights: lost.length,
    playedMs: lost.reduce((sum, fight) => sum + fight.playedMs, 0),
  };
}
