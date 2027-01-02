import { listFeature, listOnlineFeature } from '@vers/feature';
import { createQuests } from '@vers/quests';
import { createShop } from '@vers/shop';
import { createTrading } from '@vers/trading';

export const soloFeatures = [
  listFeature('quests', createQuests),
  listFeature('shop', createShop),
] as const;

export const features = [...soloFeatures, listOnlineFeature('trading', createTrading)] as const;
