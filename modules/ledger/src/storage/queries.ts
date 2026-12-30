import { createQueries } from '@vers/sqlite';
import type { LedgerTables } from '../tables/ledger.generated';

export const queries = createQueries<LedgerTables>();
