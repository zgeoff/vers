import type { SQLiteFile } from '@vers/sqlite';
import type { Clock } from '@zgeoff/std';
import { queries } from '../../tables/queries';
import type { EmptyErrorPayload, FieldConflictPayload, MissingSessionPayload } from '../types';

interface UpdateUserOpts {
  readonly context: { readonly actingUserID: null | string };
  readonly errors: {
    readonly CONFLICT: (payload: FieldConflictPayload<'username'>) => Error;
    readonly NOT_FOUND: (payload: EmptyErrorPayload) => Error;
    readonly UNAUTHORIZED: (payload: MissingSessionPayload) => Error;
  };
  readonly input: { readonly name?: string | undefined; readonly username?: string | undefined };
}

export function updateUser(
  file: SQLiteFile,
  clock: Clock,
  opts: UpdateUserOpts,
): { updatedID: string } {
  const actingUserID = opts.context.actingUserID;

  if (actingUserID === null) {
    throw opts.errors.UNAUTHORIZED({ data: { reason: 'missing-session' } });
  }

  return file.run((tx) => {
    const [user] = tx.all(
      queries
        .selectFrom('accounts_users')
        .select(['id', 'name', 'username'])
        .where('id', '=', actingUserID),
    );

    if (user === undefined) {
      throw opts.errors.NOT_FOUND({ data: {} });
    }

    if (opts.input.name === undefined && opts.input.username === undefined) {
      return { updatedID: user.id };
    }

    const name = opts.input.name ?? user.name;
    const username = opts.input.username ?? user.username;

    const taken = tx.all(
      queries
        .selectFrom('accounts_users')
        .select('id')
        .where('username', '=', username)
        .where('id', '<>', user.id),
    );

    if (taken.length > 0) {
      throw opts.errors.CONFLICT({ data: { field: 'username' } });
    }

    tx.all(
      queries
        .updateTable('accounts_users')
        .set({ name, updated_at_ms: clock.now(), username })
        .where('id', '=', user.id),
    );

    return { updatedID: user.id };
  });
}
