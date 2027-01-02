import type { PlayKind } from '../device/types';

interface MenuFeature {
  readonly needsServer: boolean;
}

// The features that the menu offers. A completely offline avatar sees none that needs a server.
export function collectMenuFeatures<Feature extends MenuFeature>(
  features: ReadonlyArray<Feature>,
  kind: PlayKind,
): ReadonlyArray<Feature> {
  return kind === 'offline' ? features.filter((feature) => !feature.needsServer) : features;
}
