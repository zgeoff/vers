import { randomBytes } from 'node:crypto';
import type { SQLiteFile } from '@vers/sqlite';
import { queries } from '../../tables/queries';
import { buildCodeHash } from '../build-code-hash';
import { APP_CODE_LASTS_MS } from '../constants';
import { findPlayerSession } from '../find-player-session';

interface AppCodeInput {
  readonly refreshToken: string;
  readonly redirectAddress: string;
  readonly challenge: string;
}

export function createAppCode(file: SQLiteFile, input: AppCodeInput, nowMs: number) {
  const code = randomBytes(32).toString('base64url');

  return file.run((tx) => {
    const session = findPlayerSession(tx, input.refreshToken, nowMs);

    if (session === null) {
      return { kind: 'signed-out' as const };
    }

    tx.all(
      queries
        .deleteFrom('accounts_app_codes')
        .where('session_id', '=', session.sessionID)
        .where('expires_at_ms', '<=', nowMs),
    );

    tx.all(
      queries.insertInto('accounts_app_codes').values({
        code_hash: buildCodeHash(code),
        session_id: session.sessionID,
        app_session_id: null,
        redirect_address: input.redirectAddress,
        challenge: input.challenge,
        expires_at_ms: nowMs + APP_CODE_LASTS_MS,
      }),
    );

    return { kind: 'code' as const, code };
  });
}
