import { createQueries } from '@vers/sqlite';
import type { AccountsTables } from './accounts.generated';

export const queries = createQueries<AccountsTables>();
