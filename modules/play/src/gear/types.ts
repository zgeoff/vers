import type { LedgerTransaction } from '@vers/ledger';
import type { AvatarID } from '@vers/ledger-contract';
import type { SentWearFact } from '@vers/rules';
import type { GearRight } from '../types';

export type RightReader = Pick<LedgerTransaction, 'readRight'>;

export interface OwnRight extends GearRight {
  readonly avatarID: AvatarID;
  readonly historyID: string;
}

export interface Preparation {
  readonly right: OwnRight;
  readonly fact: SentWearFact;
}
