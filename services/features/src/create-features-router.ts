import { implement } from '@orpc/server';
import type { FeatureCalls } from '@vers/feature';
import { contract } from '@vers/feature-contract';

interface PlayerContext {
  readonly player: { readonly accountID: string; readonly sessionID: string };
}

export function createFeaturesRouter(features: FeatureCalls) {
  const os = implement(contract.players).$context<PlayerContext>();

  return {
    callFeature: os.callFeature.handler((options) =>
      features.call(options.context.player, options.input),
    ),
  };
}
