import type { Name } from '@vers/ledger-contract';

export interface Quest {
  readonly questID: string;
  readonly title: string;
  readonly gold: number;
  readonly task: KillTask | HandInTask;
}

interface KillTask {
  readonly kind: 'kills';
  readonly enemy: string;
  readonly amount: number;
}

export interface HandInTask {
  readonly kind: 'hand-in';
  readonly name: Name;
  readonly amount: number;

  // what the quest gives when it is taken and burns with the goods, for a drop that waits for it
  readonly mark: Name | null;
}

// one for each quest that the avatar took. The row's ID is the quest's
export interface QuestRow {
  readonly takenAtMs: number;
  readonly kills: number;
  readonly isPaid: boolean;
}
