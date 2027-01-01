import { screens } from '../screens.generated';
import type { FeatureScreen } from './types';

type FeatureName = keyof typeof screens;

interface ListedFeature {
  readonly name: FeatureName;
  readonly path: `/${FeatureName}`;
  readonly screen: FeatureScreen;
}

// each feature of the generated list, and where its page lives
export function listFeatures(): ReadonlyArray<ListedFeature> {
  const listed: Readonly<Record<string, FeatureScreen>> = screens;

  return Object.entries(listed).flatMap(([name, screen]) =>
    isFeatureName(name) ? [{ name, path: `/${name}` as const, screen }] : [],
  );
}

function isFeatureName(name: string): name is FeatureName {
  return Object.hasOwn(screens, name);
}
