import { getEffectPackage } from './get-effect-package';
import type { FeatureFolder } from './types';

interface Registered {
  readonly features: ReadonlyArray<FeatureFolder>;
  readonly screens: ReadonlyArray<string>;
  readonly packages: ReadonlySet<string>;
}

// The only manifests outside a feature or an effect that may depend on one, with what each lists.
export function listRegistrations(data: Registered): Record<string, Array<string>> {
  const names = (kinds: ReadonlyArray<FeatureFolder['kind']>) =>
    data.features.filter((feature) => kinds.includes(feature.kind)).map((feature) => feature.name);

  return {
    'modules/rules/package.json': names(['effect']).map((name) => getEffectPackage(name)),
    'services/features/package.json': names(['solo', 'online']).map((name) => `@vers/${name}`),
    'modules/local-game/package.json': names(['solo']).map((name) => `@vers/${name}`),
    'modules/game-client/package.json': data.screens
      .map((name) => `@vers/${name}-contract`)
      .filter((name) => data.packages.has(name)),
  };
}
