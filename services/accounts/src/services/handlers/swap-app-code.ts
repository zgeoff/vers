import { randomBytes } from 'node:crypto';
import { createId } from '@paralleldrive/cuid2';
import type { AppSession } from '@vers/accounts-contract';
import type { SQLiteFile } from '@vers/sqlite';
import { recordSignIn } from '../../session/metrics/record-sign-in';
import { queries } from '../../tables/queries';
import { buildCodeHash } from '../build-code-hash';

interface SwapInput {
  readonly code: string;
  readonly redirectAddress: string;
  readonly verifier: string;
}

type SwapAnswer =
  | { readonly kind: 'refused' }
  | { readonly kind: 'session'; readonly session: AppSession };

export function swapAppCode(file: SQLiteFile, input: SwapInput, nowMs: number): SwapAnswer {
  const outcome = writeSwap(file, input, nowMs);

  if (outcome.kind !== 'swapped') {
    return outcome;
  }

  recordSignIn('desktop');

  return { kind: 'session', session: outcome.session };
}

type SwapOutcome = SwapAnswer | { readonly kind: 'swapped'; readonly session: AppSession };

function writeSwap(file: SQLiteFile, input: SwapInput, nowMs: number): SwapOutcome {
  return file.run((tx) => {
    const [code] = tx.all(
      queries
        .selectFrom('accounts_app_codes')
        .selectAll()
        .where('code_hash', '=', buildCodeHash(input.code))
        .where('redirect_address', '=', input.redirectAddress)
        .where('challenge', '=', buildCodeHash(input.verifier))
        .where('expires_at_ms', '>', nowMs),
    );

    if (code === undefined) {
      return { kind: 'refused' };
    }

    const [session] = tx.all(
      queries
        .selectFrom('accounts_sessions')
        .selectAll()
        .where('id', '=', code.session_id)
        .where('verified', '=', 1)
        .where('expires_at_ms', '>', nowMs),
    );

    if (session === undefined || session.refresh_token === null) {
      return { kind: 'refused' };
    }

    const kept = { accountID: session.user_id, expiresAtMs: session.expires_at_ms };

    if (code.swapped === 1) {
      return {
        kind: 'session',
        session: { ...kept, sessionID: session.id, refreshToken: session.refresh_token },
      };
    }

    const sessionID = createId();
    const refreshToken = randomBytes(32).toString('base64url');

    // an account has one session, and the end of the browser's takes the code with it
    tx.all(queries.deleteFrom('accounts_sessions').where('id', '=', session.id));

    tx.all(
      queries.insertInto('accounts_sessions').values({
        ...session,
        id: sessionID,
        refresh_token: refreshToken,
        previous_refresh_token: null,
        rotation_grace_until_ms: null,
        created_at_ms: nowMs,
        updated_at_ms: nowMs,
      }),
    );

    tx.all(
      queries
        .insertInto('accounts_app_codes')
        .values({ ...code, session_id: sessionID, swapped: 1 }),
    );

    return { kind: 'swapped', session: { ...kept, sessionID, refreshToken } };
  });
}
