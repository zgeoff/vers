import type { Feature, FeatureDeps } from '@vers/feature';
import { contract } from '@vers/shop-contract';
import { createShopCalls } from './create-shop-calls';

export function createShop(deps: FeatureDeps): Feature<'shop', { price: number }, typeof contract> {
  const shop = createShopCalls(deps.ledger);

  return {
    id: 'shop',
    rowSchema: shop.rowSchema,
    faucetPerDay: shop.faucetPerDay,
    contract,
    figures: [],
    calls: { listOffers: shop.listOffers, sell: shop.sell },
  };
}
