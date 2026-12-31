import type { SQLiteFile } from '@vers/sqlite';
import { queries } from '../../tables/queries';
import type { MissingSessionPayload } from '../types';

interface RemoveSessionOpts {
  readonly context: { readonly actingUserID: null | string };
  readonly errors: {
    readonly UNAUTHORIZED: (payload: MissingSessionPayload) => Error;
  };
  readonly input: { readonly id: string };
}

export function removeSession(file: SQLiteFile, opts: RemoveSessionOpts): Record<string, never> {
  const actingUserID = opts.context.actingUserID;

  if (actingUserID === null) {
    throw opts.errors.UNAUTHORIZED({ data: { reason: 'missing-session' } });
  }

  file.run((tx) => {
    tx.all(
      queries
        .deleteFrom('accounts_sessions')
        .where('id', '=', opts.input.id)
        .where('user_id', '=', actingUserID),
    );
  });

  return {};
}
