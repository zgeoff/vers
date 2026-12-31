import type { RollStream } from '@vers/rolls';
import { pickWeighted } from '@vers/rolls';
import type { Affix, AffixContent, BaseContent, ItemContent, RarityContent } from './types';

export function rollAffixes(
  content: ItemContent,
  base: BaseContent,
  rarity: RarityContent,
  rolls: RollStream,
): ReadonlyArray<Affix> {
  const count = Math.min(rolls.rollRange(rarity.least, rarity.most), base.slots);

  // sorts by name for a canonical, order-independent pool
  let entries = content.affixes.filter((affix) => affix.fits.includes(base.class));

  entries.sort((left, right) => (left.name < right.name ? -1 : 1));

  const affixes: Array<Affix> = [];

  for (let pick = 0; pick < count && entries.length > 0; pick += 1) {
    const picked = pickWeighted(
      rolls,
      entries.map((affix) => ({ value: affix, weight: affix.weight })),
    );

    affixes.push(rollValue(picked, rolls));

    entries = entries.filter((affix) => affix.group !== picked.group);
  }

  return affixes;
}

function rollValue(affix: AffixContent, rolls: RollStream): Affix {
  const line = affix.line;
  const roll = rolls.rollRange(0, 999);
  const amount = line.least + Math.floor((2 * roll * (line.most - line.least) + 999) / 1998);

  return { affix: affix.name, roll, line: { stat: line.stat, amount } };
}
