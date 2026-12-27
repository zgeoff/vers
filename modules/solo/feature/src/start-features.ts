import { openLink } from '@vers/caller';
import { createFeatureRouter } from './create-feature-router';
import type { FeaturesParts } from './types';

export function startFeatures(parts: FeaturesParts) {
  return openLink(parts.link, createFeatureRouter(parts), parts.file);
}
