import type { GearRow } from '../types';
import type { State } from './types';

export function collectGear(
  state: Pick<State, 'items' | 'holds'>,
  avatarID: string,
  afterID: string | null,
): Array<GearRow> {
  return state.items
    .filter(
      (row) => row.owner === avatarID && (afterID === null || compareIDs(row.item.id, afterID) > 0),
    )
    .toSorted((left, right) => compareIDs(left.item.id, right.item.id))
    .slice(0, 500)
    .map((entry) => {
      const item = entry.item;
      const hold = state.holds.find((row) => row.itemID === item.id && row.endedAtMs === null);

      return hold
        ? { kind: 'held', item, holdID: hold.holdID, feature: hold.feature, lentTo: null }
        : { kind: 'free', item };
    });
}

// SQLite compares UTF-8 bytes, which sort valid text by code point.
function compareIDs(left: string, right: string) {
  let offset = 0;

  for (const char of left) {
    const difference = (char.codePointAt(0) ?? 0) - (right.codePointAt(offset) ?? -1);

    if (difference !== 0) {
      return difference;
    }

    offset += char.length;
  }

  return left.length - right.length;
}
