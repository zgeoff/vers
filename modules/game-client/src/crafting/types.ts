import type { InferContractRouterOutputs } from '@orpc/contract';
import type { contract } from '@vers/crafting-contract';
import type { CraftLine } from '@vers/ledger-contract';
import type { useFeature } from '../feature-host/use-feature';
import type { OwnedItem } from '../live/items/types';

export type CraftingClient = ReturnType<typeof useFeature<typeof contract>>;

export type Recipe = InferContractRouterOutputs<typeof contract>['listOffers']['recipes'][number];

// what one recipe can do to one item, with the revision that the player sees it under
export interface CraftOffer {
  readonly recipe: Recipe;
  readonly revision: string;

  // whether the item has an empty slot
  readonly hasRoom: boolean;

  // none when the recipe can't change the item as it is
  readonly adds: ReadonlyArray<CraftLine>;
}

export interface CraftChoice extends CraftOffer {
  readonly item: OwnedItem;
}
