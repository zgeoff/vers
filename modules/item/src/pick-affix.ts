import type { RollStream } from '@vers/rolls';
import { pickWeighted } from '@vers/rolls';
import type { Affix, AffixContent } from './types';

interface PickedAffix {
  readonly affix: Affix;
  readonly group: AffixContent['group'];
}

export function pickAffix(pool: ReadonlyArray<AffixContent>, rolls: RollStream): PickedAffix {
  // sorts by name for a canonical, order-independent pool
  const entries = pool.toSorted((left, right) => (left.name < right.name ? -1 : 1));

  const picked = pickWeighted(
    rolls,
    entries.map((affix) => ({ value: affix, weight: affix.weight })),
  );

  const line = picked.line;
  const roll = rolls.rollRange(0, 999);
  const amount = line.least + Math.floor((2 * roll * (line.most - line.least) + 999) / 1998);

  return {
    affix: { affix: picked.name, roll, line: { stat: line.stat, amount } },
    group: picked.group,
  };
}
