import type { SQLiteFile } from '@vers/sqlite';
import { queries } from '../../tables/queries';
import { ACCESS_TOKEN_DURATION } from '../constants';
import { createJWT } from '../create-jwt';
import { recordSignIn } from '../metrics/record-sign-in';
import type { EmptyErrorPayload, SessionSigningDeps } from '../types';

interface VerifySessionOpts {
  readonly errors: {
    readonly NOT_FOUND: (payload: EmptyErrorPayload) => Error;
  };
  readonly input: { readonly id: string };
}

export async function verifySession(
  file: SQLiteFile,
  deps: SessionSigningDeps,
  opts: VerifySessionOpts,
): Promise<{ accessToken: string; refreshToken: string }> {
  const [session] = file.read(
    queries
      .selectFrom('accounts_sessions')
      .select(['expires_at_ms', 'id', 'user_id'])
      .where('id', '=', opts.input.id)
      .where('verified', '=', 0),
  );

  if (session === undefined) {
    throw opts.errors.NOT_FOUND({ data: {} });
  }

  const accessTokenExpiresAt = new Date(deps.clock.now() + ACCESS_TOKEN_DURATION);

  const tokenPair = await Promise.all([
    createJWT({
      apiIdentifier: deps.apiIdentifier,
      expiresAt: new Date(session.expires_at_ms),
      keyID: deps.keyID,
      signingKey: deps.signingKey,
      userID: session.user_id,
    }),
    createJWT({
      apiIdentifier: deps.apiIdentifier,
      expiresAt: accessTokenExpiresAt,
      keyID: deps.keyID,
      signingKey: deps.signingKey,
      userID: session.user_id,
    }),
  ]);

  file.run((tx) => {
    tx.all(
      queries
        .deleteFrom('accounts_sessions')
        .where('user_id', '=', session.user_id)
        .where('kind', '=', 'browser')
        .where('id', '<>', session.id),
    );

    const verified = tx.all(
      queries
        .updateTable('accounts_sessions')
        .set({ refresh_token: tokenPair[0], updated_at_ms: deps.clock.now(), verified: 1 })
        .where('id', '=', session.id)
        .where('verified', '=', 0)
        .returning('id'),
    );

    if (verified.length === 0) {
      throw opts.errors.NOT_FOUND({ data: {} });
    }
  });

  recordSignIn('browser');

  return { accessToken: tokenPair[1], refreshToken: tokenPair[0] };
}
