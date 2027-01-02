import type { KnownAvatar, Play, WayToPlay } from '../../device/types';

const MOST_OF_A_WAY = 5;
const WAYS: ReadonlyArray<WayToPlay> = ['trade', 'self-found', 'offline'];

interface RosterAvatar {
  readonly id: string;
  readonly name: string;
  readonly level: number | null;
  readonly way: WayToPlay;
  readonly isElsewhere: boolean;
}

interface Roster {
  readonly avatars: ReadonlyArray<RosterAvatar>;

  // no way to play has room for another
  readonly isAtCap: boolean;
}

// One list of the avatars of both kinds of play, with the ones that this page can play first.
export function joinRosters(
  play: Pick<Play, 'kind' | 'others'>,
  own: ReadonlyArray<KnownAvatar>,
): Roster {
  const isOffline = play.kind === 'offline';

  const avatars = [
    ...own.map((avatar) => buildEntry(avatar, isOffline, false)),
    ...play.others.map((avatar) => buildEntry(avatar, !isOffline, true)),
  ];

  return {
    avatars,
    isAtCap: WAYS.every(
      (way) => avatars.filter((avatar) => avatar.way === way).length >= MOST_OF_A_WAY,
    ),
  };
}

function buildEntry(avatar: KnownAvatar, isOffline: boolean, isElsewhere: boolean): RosterAvatar {
  return {
    id: avatar.avatarID,
    name: avatar.name,
    level: avatar.level,
    way: isOffline ? 'offline' : avatar.way,
    isElsewhere,
  };
}
