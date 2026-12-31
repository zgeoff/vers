import type { UserData } from '@vers/accounts-contract';
import type { SQLiteFile } from '@vers/sqlite';
import { queries } from '../../tables/queries';
import type { MissingSessionPayload } from '../types';
import { toUserData } from './to-user-data';

interface ReadCurrentUserOpts {
  readonly context: { readonly actingUserID: null | string };
  readonly errors: {
    readonly UNAUTHORIZED: (payload: MissingSessionPayload) => Error;
  };
}

export function readCurrentUser(file: SQLiteFile, opts: ReadCurrentUserOpts): UserData {
  if (opts.context.actingUserID === null) {
    throw opts.errors.UNAUTHORIZED({ data: { reason: 'missing-session' } });
  }

  const [row] = file.read(
    queries.selectFrom('accounts_users').selectAll().where('id', '=', opts.context.actingUserID),
  );

  if (row === undefined) {
    throw opts.errors.UNAUTHORIZED({ data: { reason: 'missing-session' } });
  }

  return toUserData(row);
}
