import type { SessionData } from '@vers/accounts-contract';
import type { SQLiteFile } from '@vers/sqlite';
import { queries } from '../../tables/queries';
import type { MissingSessionPayload } from '../types';
import { toSessionData } from './to-session-data';

interface ReadSessionOpts {
  readonly context: { readonly actingUserID: null | string };
  readonly errors: {
    readonly UNAUTHORIZED: (payload: MissingSessionPayload) => Error;
  };
  readonly input: { readonly id: string };
}

export function readSession(file: SQLiteFile, opts: ReadSessionOpts): SessionData | null {
  if (opts.context.actingUserID === null) {
    throw opts.errors.UNAUTHORIZED({ data: { reason: 'missing-session' } });
  }

  const [row] = file.read(
    queries
      .selectFrom('accounts_sessions')
      .selectAll()
      .where('id', '=', opts.input.id)
      .where('user_id', '=', opts.context.actingUserID),
  );

  return row === undefined ? null : toSessionData(row);
}
