import type { FeatureDeps, OnlineFeature } from '@vers/feature';
import { contract } from '@vers/trading-contract';
import { createTradingCalls } from './create-trading-calls';
import { rowSchema } from './row-schema';
import type { Row } from './types';

export function createTrading(deps: FeatureDeps): OnlineFeature<'trading', Row, typeof contract> {
  const trading = createTradingCalls(deps);

  return {
    id: 'trading',
    rowSchema,
    faucetPerDay: [],
    contract,
    figures: [],
    onDue: trading.onDue,
    calls: {
      browse: trading.browse,
      readMine: trading.readMine,
      putUp: trading.putUp,
      buy: trading.buy,
      takeBack: trading.takeBack,
    },
  };
}
