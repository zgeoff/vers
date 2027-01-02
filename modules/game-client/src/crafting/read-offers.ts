import invariant from 'tiny-invariant';
import type { CraftOffer, CraftingClient } from './types';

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

      invariant(recipe, 'Each offer comes with its recipe');

      offers.set(offer.itemID, [
        ...(offers.get(offer.itemID) ?? []),
        { recipe, revision: page.revision, adds: offer.adds },
      ]);
    }

    afterID = page.nextID;
  } while (afterID !== null);

  return offers;
}
