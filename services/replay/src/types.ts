import type { Clock, Link } from '@vers/caller';
import type { SentChains, SentChainsAnswer, SentFight, SentProof } from '@vers/replay-contract';

export interface ReplayParts {
  readonly link: Link<ReplayCalls>;
  readonly threads: number;
  readonly openThread: () => FightThread;
  readonly clock: Clock;
}

export interface ReplayCalls {
  readonly play: (fight: Fight) => Promise<SentProof>;
  readonly playChains: (
    rulesFile: Fight['rulesFile'],
    chains: SentChains,
  ) => Promise<SentChainsAnswer>;
}

export interface Fight extends Omit<SentFight, 'stageKey'> {
  readonly stageKey: Uint8Array | null;
}

export interface FightThread extends ReplayCalls {
  readonly end: () => Promise<void>;
}
