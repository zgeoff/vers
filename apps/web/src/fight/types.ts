import type { ShownFrame } from '@vers/device-contract';

type FightSnapshot = Pick<ShownFrame, 'atMs' | 'encounter' | 'fighters'>;

interface FightOutcome {
  readonly end: string;
  readonly cause: string | null;
}

export interface FightFrame extends Readonly<FightSnapshot>, FightOutcome {
  readonly life: number;
}

export interface FightStage {
  readonly advance: (untilMs: number) => void;
  readonly readSnapshot: () => FightSnapshot;
  readonly readOutcome: () => FightOutcome;
}
