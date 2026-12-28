import { listFeature } from '@vers/feature';
import { createShop } from '@vers/shop';

export const soloFeatures = [listFeature('shop', createShop)] as const;
export const features = [...soloFeatures] as const;
