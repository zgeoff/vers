import { onlineScreens, screens } from '../screens.generated';
import type { FeatureScreen } from './types';

type FeatureName = keyof typeof screens;

interface ListedFeature {
  readonly name: FeatureName;
  readonly path: `/${FeatureName}`;
  readonly screen: FeatureScreen;

  // a completely offline avatar has none of it, such as a market
  readonly needsServer: boolean;
}

// each feature of the generated list, and where its page lives
export function listFeatures(): ReadonlyArray<ListedFeature> {
  const listed: Readonly<Record<string, FeatureScreen>> = screens;
  const online: ReadonlyArray<string> = onlineScreens;

  return Object.entries(listed).flatMap(([name, screen]) =>
    isFeatureName(name)
      ? [{ name, path: `/${name}` as const, screen, needsServer: online.includes(name) }]
      : [],
  );
}

function isFeatureName(name: string): name is FeatureName {
  return Object.hasOwn(screens, name);
}
