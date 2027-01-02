import type { InferContractRouterOutputs } from '@orpc/contract';
import type { contract } from '@vers/crafting-contract';

type Page = InferContractRouterOutputs<typeof contract>['listOffers'];

// one recipe that adds damage to the mock sword, for 50 gold
export function buildMockOffers(overrides: Partial<Page> = {}): Page {
  return {
    revision: 'seen',
    recipes: [
      { craft: 'crafting/sharpen', title: 'Sharpen', price: [{ name: 'gold', amount: 50 }] },
    ],
    offers: [
      {
        itemID: 'sword',
        craft: 'crafting/sharpen',
        hasRoom: true,
        adds: [
          {
            affix: 'keen',
            title: 'Keen',
            stat: 'fight/damage',
            least: 2000,
            most: 4000,
            chance: 1_000_000,
          },
        ],
      },
    ],
    nextID: null,
    ...overrides,
  };
}
