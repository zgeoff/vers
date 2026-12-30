import type { Account, MintBatch } from '@vers/ledger';
import type { AvatarID, Economy } from '@vers/ledger-contract';
import type { Figure, Worn } from '@vers/report';
import type { Difference, FightToReplay, PlayedEntry, Proof, SettledState } from '../types';

export type Pending = Omit<FightToReplay, 'stageKey'>;

export type Verdict = Extract<Proof, { kind: 'proved' | 'differs' }>;

export type Settlement = 'moved' | 'held' | 'settled';

export type Wait = Exclude<Proof, Verdict>['kind'];

export type Pass = Settlement | Wait | 'idle';

export interface Payment {
  readonly isNext: (entryID: string, settledID: string | null) => boolean;
  readonly hold: (fault: Extract<Proof, { kind: 'differs' }>) => undefined;
  readonly settle: (state: SettledState, paidXP: number) => undefined;
  readonly readAccount: (id: AvatarID) => Pick<Account, 'counts' | 'economy'>;
  readonly submit: (batch: MintBatch) => {
    readonly kind: 'done' | 'refused' | 'in-use' | 'unknown';
  };
  readonly checkReportFigures: (figures: ReadonlyArray<Figure>) => Difference | null;
  readonly addReport: (input: ReportInput) => undefined;
}

interface ReportInput {
  readonly entry: PlayedEntry;
  readonly figures: ReadonlyArray<Figure>;
  readonly worn: ReadonlyArray<Worn>;
  readonly xp: number;
  readonly economy: Economy;
}
