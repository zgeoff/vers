import type { AvatarRow, PlayStep } from '../types';
import { buildPlaceSweep } from './build-place-sweep';
import { pickRows } from './pick-rows';

const PAGE = 500;

export function removeSent(row: AvatarRow, beforeMs: number, next: PlayStep | null): PlayStep {
  const avatarID = row.avatar.identity.avatarID;

  const retained = new Set(row.avatar.summary.closes.map((close) => close.entryID));

  return {
    scope: [{ table: 'link', under: [avatarID], after: row.firstLink - 1, limit: PAGE }],
    decide: (rows) => {
      const links = pickRows(rows, 'link');

      const kept = links.findIndex(
        (link) =>
          link.id[1] > row.stored.position || link.value.savedAtMs >= beforeMs + row.shiftMs,
      );

      const expired = kept === -1 ? links : links.slice(0, kept);
      const firstLink = (expired.at(-1)?.id[1] ?? row.firstLink - 1) + 1;

      const rights = row.rights.filter(
        (right) => right.state !== 'returned' || (right.lastPosition ?? 0) >= firstLink,
      );

      const compacted = { ...row, firstLink, rights };

      const isGone = (linkID: string, place: AvatarRow['tip']) =>
        place.position < firstLink - 1 && !retained.has(linkID);

      return {
        removes: [{ table: 'link', ids: expired.map((link) => link.id) }],
        puts: [{ table: 'avatar', id: [avatarID], value: compacted }],
        next:
          expired.length === PAGE
            ? removeSent(compacted, beforeMs, next)
            : buildPlaceSweep(avatarID, isGone, next),
      };
    },
  };
}
