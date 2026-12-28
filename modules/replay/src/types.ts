import type { Clock, Link } from '@vers/caller';
import type { FightToReplay, Proof, Replay } from '@vers/play/contract';

export interface ReplayParts {
  readonly link: Link<Replay>;
  readonly threads: number;
  readonly openThread: () => FightThread;
  readonly clock: Clock;
}

export interface FightThread {
  readonly play: (fight: FightToReplay) => Promise<Proof>;
  readonly playChains: Replay['playChains'];
  readonly end: () => Promise<void>;
}
