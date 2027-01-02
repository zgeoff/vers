import { createCrafting } from '@vers/crafting';
import { listFeature, listOnlineFeature } from '@vers/feature';
import { createGuild } from '@vers/guild';
import { createQuests } from '@vers/quests';
import { createShop } from '@vers/shop';
import { createTrading } from '@vers/trading';

export const soloFeatures = [
  listFeature('crafting', createCrafting),
  listFeature('quests', createQuests),
  listFeature('shop', createShop),
] as const;

export const features = [
  ...soloFeatures,
  listOnlineFeature('guild', createGuild),
  listOnlineFeature('trading', createTrading),
] as const;
