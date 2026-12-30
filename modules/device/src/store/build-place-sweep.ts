import type { Place, PlayStep } from '../types';
import { pickRows } from './pick-rows';

const PAGE = 500;

export function buildPlaceSweep(
  avatarID: string,
  isGone: (linkID: string, place: Place) => boolean,
  next: PlayStep | null,
  after?: string,
): PlayStep {
  return {
    scope: [
      {
        table: 'place',
        under: [avatarID],
        limit: PAGE,
        ...(after === undefined ? {} : { after }),
      },
    ],
    decide: (rows) => {
      const places = pickRows(rows, 'place');
      const last = places.at(-1);

      const ids = places
        .filter((place) => isGone(place.id[1], place.value))
        .map((place) => place.id);

      return {
        removes: [{ table: 'place', ids }],
        puts: [],
        next:
          last && places.length === PAGE
            ? buildPlaceSweep(avatarID, isGone, next, last.id[1])
            : next,
      };
    },
  };
}
