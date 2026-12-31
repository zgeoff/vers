import { createId } from '@paralleldrive/cuid2';
import type { SessionData } from '@vers/accounts-contract';
import type { DB } from '@vers/db';
import type { Kysely } from 'kysely';
import { SESSION_DURATION_LONG, SESSION_DURATION_SHORT } from '../constants';
import type { EmptyErrorPayload } from '../types';
import { toSessionData } from './to-session-data';

interface CreateSessionOpts {
  readonly errors: {
    readonly PASSWORD_CHANGED: (payload: EmptyErrorPayload) => Error;
  };
  readonly input: {
    readonly expiresAt?: Date | undefined;
    readonly ipAddress: string;
    readonly passwordVersion: number;
    readonly rememberMe?: boolean | undefined;
    readonly userID: string;
  };
}

export async function createSession(db: Kysely<DB>, opts: CreateSessionOpts): Promise<SessionData> {
  const sessionDuration =
    opts.input.rememberMe === true ? SESSION_DURATION_LONG : SESSION_DURATION_SHORT;

  const sessionExpiresAt = opts.input.expiresAt ?? new Date(Date.now() + sessionDuration);

  // locking the account's row makes a concurrent password reset run wholly before the insert, which
  // then finds a newer version, or wholly after it, where the reset deletes the session
  const row = await db
    .with('account', (qb) =>
      qb
        .selectFrom('users')
        .select('id')
        .where('id', '=', opts.input.userID)
        .where('passwordVersion', '=', opts.input.passwordVersion)
        .forNoKeyUpdate(),
    )
    .insertInto('sessions')
    .columns(['expiresAt', 'id', 'ipAddress', 'userId', 'verified'])
    .expression((eb) =>
      eb
        .selectFrom('account')
        .select((select) => [
          select.val(sessionExpiresAt).as('expiresAt'),
          select.val(createId()).as('id'),
          select.val(opts.input.ipAddress).as('ipAddress'),
          'account.id as userId',
          select.lit(false).as('verified'),
        ]),
    )
    .returningAll()
    .executeTakeFirst();

  if (row === undefined) {
    throw opts.errors.PASSWORD_CHANGED({ data: {} });
  }

  return toSessionData(row);
}
