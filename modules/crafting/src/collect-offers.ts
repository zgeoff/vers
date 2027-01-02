import { collectCraftLines } from '@vers/item';
import type { CraftContent, Item, ItemContent } from '@vers/item';

// what each recipe can add to each item of a class that it fits, which is nothing once it is full
export function collectOffers(
  items: ReadonlyArray<Item>,
  recipes: ReadonlyArray<CraftContent>,
  content: ItemContent,
) {
  return items.flatMap((item) =>
    recipes
      .filter((recipe) => recipe.fits.includes(item.class))
      .map((recipe) => ({
        itemID: item.id,
        craft: recipe.name,
        hasRoom: item.affixes.length < item.slots,
        adds: [...collectCraftLines(item, recipe.name, content)],
      })),
  );
}
