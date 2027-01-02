import type { InferContractRouterOutputs } from '@orpc/contract';
import type { contract } from '@vers/crafting-contract';
import type { OwnedItem } from '../live/items/types';

type Page = InferContractRouterOutputs<typeof contract>['listOffers'];

export type Recipe = Page['recipes'][number];

export type PossibleLine = Page['offers'][number]['adds'][number];

// what one recipe can do to one item, with the revision that the player sees it under
export interface CraftOffer {
  readonly itemID: string;
  readonly recipe: Recipe;
  readonly revision: string;
  readonly adds: ReadonlyArray<PossibleLine>;
}

export interface CraftChoice {
  readonly item: OwnedItem;
  readonly recipe: Recipe;
  readonly revision: string;
}
