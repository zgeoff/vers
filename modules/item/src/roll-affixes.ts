import type { RollStream } from '@vers/rolls';
import { pickAffix } from './pick-affix';
import type { Affix, BaseContent, ItemContent, RarityContent } from './types';

export function rollAffixes(
  content: ItemContent,
  base: BaseContent,
  rarity: RarityContent,
  rolls: RollStream,
): ReadonlyArray<Affix> {
  const count = Math.min(rolls.rollRange(rarity.least, rarity.most), base.slots);
  let pool = content.affixes.filter((affix) => affix.fits.includes(base.class));
  const affixes: Array<Affix> = [];

  for (let pick = 0; pick < count && pool.length > 0; pick += 1) {
    const picked = pickAffix(pool, rolls);

    affixes.push(picked.affix);

    pool = pool.filter((affix) => affix.group !== picked.group);
  }

  return affixes;
}
