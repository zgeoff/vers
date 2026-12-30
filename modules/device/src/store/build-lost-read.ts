import type { AvatarRow, LostPlay, PlayRead } from '../types';
import { pickRows } from './pick-rows';

const PAGE = 500;

export function buildLostRead(
  avatars: ReadonlyArray<AvatarRow>,
  lost: LostPlay,
  after?: number,
): PlayRead<LostPlay> {
  const [row, ...others] = avatars;

  if (!row) {
    return { scope: [], visit: () => ({ value: lost }) };
  }

  return {
    scope: [
      {
        table: 'link',
        under: [row.avatar.identity.avatarID],
        after: after ?? row.stored.position,
        limit: PAGE,
      },
    ],
    visit: (rows) => {
      const links = pickRows(rows, 'link');
      const last = links.at(-1);
      let fights = lost.fights;
      let playedMs = lost.playedMs;

      for (const found of links) {
        const link = found.value.link;

        if (link.kind !== 'entry') {
          continue;
        }

        if (link.entry.role === 'closes') {
          fights++;
          playedMs += link.entry.playedMs;
        }

        if (link.entry.id === row.avatar.play.openStage?.entryID) {
          fights++;
          playedMs += row.lastStepMs;
        }
      }

      const total = { fights, playedMs };

      return {
        next:
          last && links.length === PAGE
            ? buildLostRead(avatars, total, last.id[1])
            : buildLostRead(others, total),
      };
    },
  };
}
