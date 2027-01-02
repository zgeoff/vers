import { createId } from '@paralleldrive/cuid2';
import type { SessionData } from '@vers/accounts-contract';
import type { SQLiteFile } from '@vers/sqlite';
import type { Clock } from '@zgeoff/std';
import { queries } from '../../tables/queries';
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

export function createSession(
  file: SQLiteFile,
  clock: Clock,
  opts: CreateSessionOpts,
): SessionData {
  const nowMs = clock.now();

  const sessionDuration =
    opts.input.rememberMe === true ? SESSION_DURATION_LONG : SESSION_DURATION_SHORT;

  return file.run((tx) => {
    const [account] = tx.all(
      queries
        .selectFrom('accounts_users')
        .select('id')
        .where('id', '=', opts.input.userID)
        .where('password_version', '=', opts.input.passwordVersion),
    );

    if (account === undefined) {
      throw opts.errors.PASSWORD_CHANGED({ data: {} });
    }

    const row = {
      created_at_ms: nowMs,
      expires_at_ms: opts.input.expiresAt?.getTime() ?? nowMs + sessionDuration,
      id: createId(),
      kind: 'browser',
      ip_address: opts.input.ipAddress,
      previous_refresh_token: null,
      refresh_token: null,
      rotation_grace_until_ms: null,
      updated_at_ms: nowMs,
      user_id: account.id,
      verified: 0,
    };

    tx.all(queries.insertInto('accounts_sessions').values(row));

    return toSessionData(row);
  });
}
