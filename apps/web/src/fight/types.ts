import type { LoadedRules } from '@vers/device';

export type ReleasedRules = Extract<LoadedRules, { kind: 'loaded' }>['rules'];

type Stage = ReturnType<ReleasedRules['createStage']>;

type StageOutcome = ReturnType<Stage['readOutcome']>;

type StageSnapshot = ReturnType<Stage['readSnapshot']>;

export interface FightFrame {
  readonly atMs: number;
  readonly encounter: StageSnapshot['encounter'];
  readonly life: number;
  readonly fighters: StageSnapshot['fighters'];
  readonly end: StageOutcome['end'];
  readonly cause: StageOutcome['cause'];
}
