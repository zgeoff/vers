import type { AvatarRow, PlayRead, UnsentFight } from '../types';
import { pickRows } from './pick-rows';

const PAGE = 500;

export function buildFightsRead(
  avatars: ReadonlyArray<AvatarRow>,
  fights: ReadonlyArray<UnsentFight> = [],
  after?: number,
): PlayRead<ReadonlyArray<UnsentFight>> {
  const [row, ...others] = avatars;

  if (!row) {
    return { scope: [], visit: () => ({ value: fights }) };
  }

  const openID = row.avatar.play.openStage?.entryID;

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
      const found = [...fights];

      for (const saved of links) {
        const link = saved.value.link;

        if (link.kind !== 'entry') {
          continue;
        }

        const entry = link.entry;

        if (entry.role === 'closes') {
          found.push({ entryID: entry.id, playedMs: entry.playedMs });
        } else if (entry.id === openID) {
          found.push({ entryID: entry.id, playedMs: row.lastStepMs });
        }
      }

      return {
        next:
          last && links.length === PAGE
            ? buildFightsRead(avatars, found, last.id[1])
            : buildFightsRead(others, found),
      };
    },
  };
}
