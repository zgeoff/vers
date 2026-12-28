import type { FileShape } from '@vers/sqlite';
import { createLedger } from './create-ledger';

export const gameShape = {
  name: 'game.db',
  applicationID: 0x76670001,
  migrations: [createLedger],
  onRestore: (all) => {
    all("UPDATE ledger_holds SET terms = '[]' WHERE ended_at_ms IS NULL", []);
  },
} as const satisfies FileShape;
