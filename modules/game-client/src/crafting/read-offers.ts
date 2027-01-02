import type { contract } from '@vers/crafting-contract';
import type { useFeature } from '../feature-host/use-feature';
import type { CraftOffer } from './types';

export type CraftingClient = ReturnType<typeof useFeature<typeof contract>>;

// what each recipe can do to each item, by the item, or null when the game gave no answer
export async function readOffers(
  crafting: CraftingClient,
): Promise<ReadonlyMap<string, ReadonlyArray<CraftOffer>> | null> {
  const offers = new Map<string, ReadonlyArray<CraftOffer>>();

  let afterID: string | null = null;

  do {
    const page: Awaited<ReturnType<CraftingClient['listOffers']>> = await crafting.listOffers({
      afterID,
    });

    if ('kind' in page) {
      return null;
    }

    for (const offer of page.offers) {
      const recipe = page.recipes.find((known) => known.craft === offer.craft);

      if (recipe) {
        offers.set(offer.itemID, [
          ...(offers.get(offer.itemID) ?? []),
          { itemID: offer.itemID, recipe, revision: page.revision, adds: offer.adds },
        ]);
      }
    }

    afterID = page.nextID;
  } while (afterID !== null);

  return offers;
}
