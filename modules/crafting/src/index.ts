import { contract } from '@vers/crafting-contract';
import type { Feature, FeatureDeps } from '@vers/feature';
import type { z } from 'zod';
import { createCraftingCalls } from './create-crafting-calls';

type Row = z.infer<ReturnType<typeof createCraftingCalls>['rowSchema']>;

export function createCrafting(deps: FeatureDeps): Feature<'crafting', Row, typeof contract> {
  const crafting = createCraftingCalls(deps);

  return {
    id: 'crafting',
    rowSchema: crafting.rowSchema,
    faucetPerDay: [],
    contract,
    figures: [],
    calls: { listOffers: crafting.listOffers, craft: crafting.craft },
  };
}
