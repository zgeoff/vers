import type { SQLiteFile } from '@vers/sqlite';
import type { Clock } from '@zgeoff/std';
import { queries } from '../../tables/queries';
import type { EmptyErrorPayload, FieldConflictPayload, MissingSessionPayload } from '../types';

interface UpdateEmailOpts {
  readonly context: { readonly actingUserID: null | string };
  readonly errors: {
    readonly CONFLICT: (payload: FieldConflictPayload<'email'>) => Error;
    readonly NOT_FOUND: (payload: EmptyErrorPayload) => Error;
    readonly UNAUTHORIZED: (payload: MissingSessionPayload) => Error;
  };
  readonly input: { readonly email: string };
}

export function updateEmail(
  file: SQLiteFile,
  clock: Clock,
  opts: UpdateEmailOpts,
): { updatedID: string } {
  const actingUserID = opts.context.actingUserID;

  if (actingUserID === null) {
    throw opts.errors.UNAUTHORIZED({ data: { reason: 'missing-session' } });
  }

  return file.run((tx) => {
    const [user] = tx.all(
      queries.selectFrom('accounts_users').select('email').where('id', '=', actingUserID),
    );

    if (user === undefined) {
      throw opts.errors.NOT_FOUND({ data: {} });
    }

    const taken = tx.all(
      queries
        .selectFrom('accounts_users')
        .select('id')
        .where('email', '=', opts.input.email)
        .where('id', '<>', actingUserID),
    );

    if (taken.length > 0) {
      throw opts.errors.CONFLICT({ data: { field: 'email' } });
    }

    tx.all(
      queries
        .updateTable('accounts_users')
        .set({ email: opts.input.email, updated_at_ms: clock.now() })
        .where('id', '=', actingUserID),
    );

    tx.all(
      queries
        .updateTable('accounts_verifications')
        .set({ target: opts.input.email })
        .where('target', '=', user.email)
        .where('type', 'in', ['2fa', '2fa-setup']),
    );

    return { updatedID: actingUserID };
  });
}
