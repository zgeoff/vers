import type { SessionData } from '@vers/accounts-contract';
import type { SQLiteFile } from '@vers/sqlite';
import { queries } from '../../tables/queries';
import type { MissingSessionPayload } from '../types';
import { toSessionData } from './to-session-data';

interface ReadSessionsOpts {
  readonly context: { readonly actingUserID: null | string };
  readonly errors: {
    readonly UNAUTHORIZED: (payload: MissingSessionPayload) => Error;
  };
}

// A sign-in in a browser ends each of these, and leaves the desktop app's session alone.
export function readSessions(file: SQLiteFile, opts: ReadSessionsOpts): Array<SessionData> {
  if (opts.context.actingUserID === null) {
    throw opts.errors.UNAUTHORIZED({ data: { reason: 'missing-session' } });
  }

  const rows = file.read(
    queries
      .selectFrom('accounts_sessions')
      .selectAll()
      .where('user_id', '=', opts.context.actingUserID)
      .where('kind', '=', 'browser'),
  );

  return rows.map((row) => toSessionData(row));
}
