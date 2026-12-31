import type { Tx } from '@vers/sqlite';
import type { AccountsTables } from '../../tables/accounts.generated';
import { queries } from '../../tables/queries';
import type { FieldConflictPayload } from '../types';

interface WriteNewUserErrors {
  readonly CONFLICT: (payload: FieldConflictPayload<'email' | 'username'>) => Error;
}

export function writeNewUser(
  tx: Tx,
  row: Readonly<AccountsTables['accounts_users']>,
  errors: WriteNewUserErrors,
): void {
  const taken = tx.all(
    queries
      .selectFrom('accounts_users')
      .select('email')
      .where((eb) => eb.or([eb('email', '=', row.email), eb('username', '=', row.username)])),
  );

  if (taken.length > 0) {
    const field = taken.some((user) => user.email === row.email) ? 'email' : 'username';

    throw errors.CONFLICT({ data: { field } });
  }

  tx.all(queries.insertInto('accounts_users').values(row));
}
