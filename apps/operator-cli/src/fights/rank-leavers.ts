import type { SettledFight } from '@vers/play/contract';

// a share of fewer fights says little of a player
const LEAST_FIGHTS = 50;

interface RankedAvatar {
  readonly avatarID: string;
  readonly fights: number;
  readonly abandoned: number;
  readonly share: number;
}

interface LeaverRanking {
  readonly avatars: ReadonlyArray<RankedAvatar>;

  // across every avatar, those left out among them. Null with no fights
  readonly shareOfAll: number | null;

  // the avatars with too few fights to rank
  readonly leftOut: number;
}

// Each avatar's share of abandoned fights, the highest first.
export function rankLeavers(
  fights: ReadonlyArray<Pick<SettledFight, 'avatarID' | 'end'>>,
): LeaverRanking {
  const counts = new Map<string, { fights: number; abandoned: number }>();

  let abandoned = 0;

  for (const fight of fights) {
    const count = counts.get(fight.avatarID) ?? { fights: 0, abandoned: 0 };

    count.fights += 1;

    if (fight.end !== 'ended') {
      count.abandoned += 1;
      abandoned += 1;
    }

    counts.set(fight.avatarID, count);
  }

  const avatars = [...counts]
    .filter(([, count]) => count.fights >= LEAST_FIGHTS)
    .map(([avatarID, count]) => ({
      avatarID,
      fights: count.fights,
      abandoned: count.abandoned,
      share: count.abandoned / count.fights,
    }))
    .toSorted((one, other) => other.share - one.share || other.fights - one.fights);

  return {
    avatars,
    shareOfAll: fights.length === 0 ? null : abandoned / fights.length,
    leftOut: counts.size - avatars.length,
  };
}
