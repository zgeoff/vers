import type { Name } from '@vers/ledger-contract';
import type { AffixContent, Item, ItemContent } from './types';

export function collectCraftAffixes(
  item: Item,
  craftName: Name,
  content: ItemContent,
): ReadonlyArray<AffixContent> {
  const craft = content.crafts.find((candidate) => candidate.name === craftName);

  if (!craft || !craft.fits.includes(item.class) || item.affixes.length >= item.slots) {
    return [];
  }

  const groups = new Set(item.affixes.map((affix) => affix.group));

  return content.affixes.filter(
    (affix) =>
      craft.change.affixes.includes(affix.name) &&
      affix.fits.includes(item.class) &&
      !groups.has(affix.group),
  );
}
