import type { SQLiteFile, Tx } from '@vers/sqlite';
import type { Options } from './create-ledger';
import { createLedger as createStorage } from './create-ledger';
import type {
  AvatarLedger,
  Completion,
  FeatureLedger,
  LedgerPorts,
  LedgerTransaction,
} from './types';

export type * from './types';

export const createLedger: (
  file: SQLiteFile,
  ports: LedgerPorts,
  options: Options,
) => {
  transaction: (tx: Tx) => LedgerTransaction;
  feature: (name: string) => Omit<FeatureLedger, 'readPurse'>;
  avatar: (id: string) => AvatarLedger;
  readCompletion: (feature: string, avatarID: string, key: string) => Promise<Completion>;
} = createStorage;
