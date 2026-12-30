import type { FileShape } from '@vers/sqlite';
import { createLedger, removeHoldTerms } from '../tables';

export const ledgerShape = {
  name: 'game.db',
  applicationID: 0x76670001,
  migrations: [createLedger],
  onRestore: removeHoldTerms,
} as const satisfies FileShape;
