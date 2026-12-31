import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import type { GameAnswer } from '@vers/device';
import { contract } from '@vers/feature-contract';
import type { FeatureAnswer, FeatureCall } from '@vers/feature-contract';
import { createPlayerLink } from './create-player-link';
import { readGameAnswer } from './read-game-answer';
import type { LinkOptions } from './types';

interface FeatureClient {
  readonly call: (sent: FeatureCall) => Promise<GameAnswer<FeatureAnswer>>;
}

export function createFeatureClient(options: LinkOptions): FeatureClient {
  const link = createPlayerLink(contract.players, options);
  const client: RouterContractClient<typeof contract.players> = createORPCClient(link);

  return { call: (sent) => readGameAnswer(client.callFeature(sent)) };
}
