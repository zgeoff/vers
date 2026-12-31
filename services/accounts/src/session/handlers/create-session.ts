import { createId } from '@paralleldrive/cuid2';
import type { SessionData } from '@vers/accounts-contract';
import type { DB } from '@vers/db';
import type { Kysely } from 'kysely';
import { SESSION_DURATION_LONG, SESSION_DURATION_SHORT } from '../constants';
import { toSessionData } from './to-session-data';

interface CreateSessionOpts {
  readonly input: {
    readonly expiresAt?: Date | undefined;
    readonly ipAddress: string;
    readonly rememberMe?: boolean | undefined;
    readonly userID: string;
  };
}

export async function createSession(db: Kysely<DB>, opts: CreateSessionOpts): Promise<SessionData> {
  const sessionDuration =
    opts.input.rememberMe === true ? SESSION_DURATION_LONG : SESSION_DURATION_SHORT;

  const sessionExpiresAt = opts.input.expiresAt ?? new Date(Date.now() + sessionDuration);

  const row = await db
    .insertInto('sessions')
    .values({
      expiresAt: sessionExpiresAt,
      id: createId(),
      ipAddress: opts.input.ipAddress,
      previousRefreshToken: null,
      refreshToken: null,
      userId: opts.input.userID,
      verified: false,
    })
    .returningAll()
    .executeTakeFirstOrThrow();

  return toSessionData(row);
}
