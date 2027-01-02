import { listFeature } from '@vers/feature';
import { createQuests } from '@vers/quests';
import { createShop } from '@vers/shop';

export const soloFeatures = [
  listFeature('quests', createQuests),
  listFeature('shop', createShop),
] as const;

export const features = [...soloFeatures] as const;
