import type { CraftLine, Name } from '@vers/ledger-contract';
import { collectCraftAffixes } from './collect-craft-affixes';
import type { Item, ItemContent } from './types';

// the lines that a craft may add to an item, each with its chance, and none when it adds nothing
export function collectCraftLines(
  item: Item,
  craftName: Name,
  content: ItemContent,
): ReadonlyArray<CraftLine> {
  const affixes = collectCraftAffixes(item, craftName, content);
  const weight = affixes.reduce((total, affix) => total + affix.weight, 0);

  return affixes.map((affix) => ({
    affix: affix.name,
    title: affix.title,
    stat: affix.line.stat,
    least: affix.line.least,
    most: affix.line.most,
    chance: Math.round((affix.weight / weight) * 1_000_000),
  }));
}
