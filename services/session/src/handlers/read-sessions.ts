import type { SessionData } from '@vers/accounts-contract';
import type { DB } from '@vers/db';
import type { Kysely } from 'kysely';
import type { MissingSessionPayload } from '../types';
import { toSessionData } from './to-session-data';

interface ReadSessionsOpts {
  readonly context: { readonly actingUserID: null | string };
  readonly errors: {
    readonly UNAUTHORIZED: (payload: MissingSessionPayload) => Error;
  };
}

export async function readSessions(
  db: Kysely<DB>,
  opts: ReadSessionsOpts,
): Promise<Array<SessionData>> {
  if (opts.context.actingUserID === null) {
    throw opts.errors.UNAUTHORIZED({ data: { reason: 'missing-session' } });
  }

  const rows = await db
    .selectFrom('sessions')
    .selectAll()
    .where('userId', '=', opts.context.actingUserID)
    .execute();

  return rows.map((row) => toSessionData(row));
}
