import type { PlayKind } from '../device/types';

interface PlayFeature {
  readonly needsServer: boolean;
}

// The features that this kind of play has. A completely offline avatar has none that needs a server.
export function collectPlayFeatures<Feature extends PlayFeature>(
  features: ReadonlyArray<Feature>,
  kind: PlayKind,
): ReadonlyArray<Feature> {
  return kind === 'offline' ? features.filter((feature) => !feature.needsServer) : features;
}
