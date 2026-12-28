import type { LedgerTables } from '@vers/game-tables/ledger';
import { createQueries } from '@vers/sqlite';

export const queries = createQueries<LedgerTables>();
