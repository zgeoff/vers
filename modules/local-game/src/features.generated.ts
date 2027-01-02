import { createCrafting } from '@vers/crafting';
import { listFeature } from '@vers/feature';
import { createQuests } from '@vers/quests';
import { createShop } from '@vers/shop';

export const soloFeatures = [
  listFeature('crafting', createCrafting),
  listFeature('quests', createQuests),
  listFeature('shop', createShop),
] as const;
