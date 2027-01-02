import { randomBytes } from 'node:crypto';
import { createId } from '@paralleldrive/cuid2';
import type { AppSession } from '@vers/accounts-contract';
import type { SQLiteFile, Tx } from '@vers/sqlite';
import invariant from 'tiny-invariant';
import { SESSION_DURATION_LONG } from '../../session/constants';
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

    const [browser] = tx.all(
      queries
        .selectFrom('accounts_sessions')
        .select(['id', 'ip_address', 'user_id'])
        .where('id', '=', code.session_id)
        .where('kind', '=', 'browser')
        .where('verified', '=', 1)
        .where('expires_at_ms', '>', nowMs),
    );

    if (browser === undefined) {
      return { kind: 'refused' };
    }

    if (code.app_session_id !== null) {
      return readSwapped(tx, code.app_session_id);
    }

    const session: AppSession = {
      accountID: browser.user_id,
      sessionID: createId(),
      refreshToken: randomBytes(32).toString('base64url'),
      expiresAtMs: nowMs + SESSION_DURATION_LONG,
    };

    // an account has one session in the app, and the end of the older one takes its code with it
    tx.all(
      queries
        .deleteFrom('accounts_sessions')
        .where('user_id', '=', browser.user_id)
        .where('kind', '=', 'app'),
    );

    tx.all(
      queries.insertInto('accounts_sessions').values({
        id: session.sessionID,
        kind: 'app',
        user_id: browser.user_id,
        ip_address: browser.ip_address,
        verified: 1,
        refresh_token: session.refreshToken,
        previous_refresh_token: null,
        rotation_grace_until_ms: null,
        expires_at_ms: session.expiresAtMs,
        created_at_ms: nowMs,
        updated_at_ms: nowMs,
      }),
    );

    tx.all(
      queries
        .updateTable('accounts_app_codes')
        .set({ app_session_id: session.sessionID })
        .where('code_hash', '=', code.code_hash),
    );

    return { kind: 'swapped', session };
  });
}

// the reply to the first swap was lost, so the app asks again
function readSwapped(tx: Tx, sessionID: string): SwapAnswer {
  const [session] = tx.all(
    queries.selectFrom('accounts_sessions').selectAll().where('id', '=', sessionID),
  );

  invariant(
    session !== undefined && session.refresh_token !== null,
    "the code goes with the app's session",
  );

  return {
    kind: 'session',
    session: {
      accountID: session.user_id,
      sessionID: session.id,
      refreshToken: session.refresh_token,
      expiresAtMs: session.expires_at_ms,
    },
  };
}
