import type { LedgerTransaction } from '@vers/ledger';
import type { AvatarID } from '@vers/ledger-contract';
import type { GearRight } from '../types';

export type RightReader = Pick<LedgerTransaction, 'readRight'>;

export interface OwnRight extends GearRight {
  readonly avatarID: AvatarID;
  readonly historyID: string;
}
