import type { DB } from '@vers/db';
import type { Kysely } from 'kysely';
import { ACCESS_TOKEN_DURATION } from '../constants';
import { createJWT } from '../create-jwt';
import type { EmptyErrorPayload, SessionSigningDeps } from '../types';

interface VerifySessionOpts {
  readonly errors: {
    readonly NOT_FOUND: (payload: EmptyErrorPayload) => Error;
  };
  readonly input: { readonly id: string };
}

export async function verifySession(
  db: Kysely<DB>,
  deps: SessionSigningDeps,
  opts: VerifySessionOpts,
): Promise<{ accessToken: string; refreshToken: string }> {
  const session = await db
    .selectFrom('sessions')
    .selectAll()
    .where('id', '=', opts.input.id)
    .where('verified', '=', false)
    .executeTakeFirst();

  if (session === undefined) {
    throw opts.errors.NOT_FOUND({ data: {} });
  }

  const accessTokenExpiresAt = new Date(Date.now() + ACCESS_TOKEN_DURATION);

  const tokenPair = await Promise.all([
    createJWT({
      apiIdentifier: deps.apiIdentifier,
      expiresAt: session.expiresAt,
      keyID: deps.keyID,
      signingKey: deps.signingKey,
      userID: session.userId,
    }),
    createJWT({
      apiIdentifier: deps.apiIdentifier,
      expiresAt: accessTokenExpiresAt,
      keyID: deps.keyID,
      signingKey: deps.signingKey,
      userID: session.userId,
    }),
  ]);

  const verified = await db.transaction().execute(async (trx) => {
    // without this lock, a password reset or a second takeover for the same account deadlocks with
    // this one: each would hold the session row that the other deletes next
    await trx
      .selectFrom('users')
      .select('id')
      .where('id', '=', session.userId)
      .forNoKeyUpdate()
      .execute();

    return runVerifyAndEvict(trx, session.id, tokenPair[0]);
  });

  if (verified.length === 0) {
    throw opts.errors.NOT_FOUND({ data: {} });
  }

  return { accessToken: tokenPair[1], refreshToken: tokenPair[0] };
}

function runVerifyAndEvict(
  db: Kysely<DB>,
  sessionId: string,
  refreshToken: string,
): Promise<Array<{ readonly id: string }>> {
  return db
    .with('verified', (qb) =>
      qb
        .updateTable('sessions')
        .set({ refreshToken, verified: true })
        .where('id', '=', sessionId)
        .where('verified', '=', false)
        .returning(['id', 'userId']),
    )
    .with('evicted', (qb) =>
      qb
        .deleteFrom('sessions')
        .where('userId', 'in', (eb) => eb.selectFrom('verified').select('userId'))
        .where('id', '<>', sessionId)
        .returning('id'),
    )
    .selectFrom('verified')
    .select('id')
    .execute();
}
