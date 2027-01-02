import invariant from 'tiny-invariant';
import type { CraftOffer, CraftingClient } from './types';

interface Offers {
  // the name of each thing that a recipe costs
  readonly costs: ReadonlySet<string>;

  // what each recipe can do to each item, by the item
  readonly byItem: ReadonlyMap<string, ReadonlyArray<CraftOffer>>;
}

// everything that the player can craft, or null when the game gave no answer
export async function readOffers(crafting: CraftingClient): Promise<Offers | null> {
  const costs = new Set<string>();
  const byItem = new Map<string, ReadonlyArray<CraftOffer>>();

  let afterID: string | null = null;

  do {
    const page: Awaited<ReturnType<CraftingClient['listOffers']>> = await crafting.listOffers({
      afterID,
    });

    if ('kind' in page) {
      return null;
    }

    for (const count of page.recipes.flatMap((recipe) => recipe.price)) {
      costs.add(count.name);
    }

    for (const offer of page.offers) {
      const recipe = page.recipes.find((known) => known.craft === offer.craft);

      invariant(recipe, 'Each offer comes with its recipe');

      byItem.set(offer.itemID, [
        ...(byItem.get(offer.itemID) ?? []),
        { recipe, revision: page.revision, hasRoom: offer.hasRoom, adds: offer.adds },
      ]);
    }

    afterID = page.nextID;
  } while (afterID !== null);

  return { costs, byItem };
}
