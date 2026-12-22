import type { RevealedNodeSeed, StartStampsPreference } from '../submission/types';
import type { WorkerContext } from './types';

interface CacheNodeSeedsInput {
  readonly avatarID: string;
  readonly seeds: ReadonlyArray<RevealedNodeSeed>;
  readonly stamps: StartStampsPreference;
}

export async function handleCacheNodeSeedsMessage(
  context: WorkerContext,
  input: Readonly<CacheNodeSeedsInput>,
): Promise<void> {
  await Promise.all([
    context.getOutbox().writeNodeSeeds(input.avatarID, input.seeds),
    context.getOutbox().writeStartStamps(input.stamps),
  ]);
}
