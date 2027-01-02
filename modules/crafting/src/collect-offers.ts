import { collectCraftAffixes } from '@vers/item';
import type { CraftContent, Item, ItemContent } from '@vers/item';

// what each recipe can add to each item, and nothing for an item that a recipe doesn't fit
export function collectOffers(
  items: ReadonlyArray<Item>,
  recipes: ReadonlyArray<CraftContent>,
  content: ItemContent,
) {
  return items.flatMap((item) =>
    recipes.flatMap((recipe) => {
      const affixes = collectCraftAffixes(item, recipe.name, content);

      if (affixes.length === 0) {
        return [];
      }

      const weight = affixes.reduce((total, affix) => total + affix.weight, 0);

      const adds = affixes.map((affix) => ({
        affix: affix.name,
        title: affix.title,
        stat: affix.line.stat,
        least: affix.line.least,
        most: affix.line.most,
        chance: Math.round((affix.weight / weight) * 1_000_000),
      }));

      return [{ itemID: item.id, craft: recipe.name, adds }];
    }),
  );
}
