import type { SQLiteFile } from '@vers/sqlite';
import type { Clock } from '@zgeoff/std';
import { queries } from '../../tables/queries';
import type { EmptyErrorPayload, MissingSessionPayload } from '../types';

interface ChangePasswordOpts {
  readonly context: {
    readonly actingSessionID: null | string;
    readonly actingUserID: null | string;
  };
  readonly errors: {
    readonly NOT_FOUND: (payload: EmptyErrorPayload) => Error;
    readonly PASSWORD_CHANGED: (payload: EmptyErrorPayload) => Error;
    readonly UNAUTHORIZED: (payload: MissingSessionPayload) => Error;
  };
  readonly input: { readonly password: string; readonly passwordVersion: number };
}

export async function changePassword(
  file: SQLiteFile,
  clock: Clock,
  opts: ChangePasswordOpts,
): Promise<{ updatedID: string }> {
  const actingSessionID = opts.context.actingSessionID;
  const actingUserID = opts.context.actingUserID;

  if (actingUserID === null || actingSessionID === null) {
    throw opts.errors.UNAUTHORIZED({ data: { reason: 'missing-session' } });
  }

  const passwordHash = await Bun.password.hash(opts.input.password, 'argon2id');

  return file.run((tx) => {
    const [user] = tx.all(
      queries
        .selectFrom('accounts_users')
        .select(['id', 'password_version'])
        .where('id', '=', actingUserID),
    );

    if (user === undefined) {
      throw opts.errors.NOT_FOUND({ data: {} });
    }

    if (user.password_version !== opts.input.passwordVersion) {
      throw opts.errors.PASSWORD_CHANGED({ data: {} });
    }

    const kept = tx.all(
      queries
        .selectFrom('accounts_sessions')
        .select('id')
        .where('id', '=', actingSessionID)
        .where('user_id', '=', actingUserID)
        .where('verified', '=', 1),
    );

    if (kept.length === 0) {
      throw opts.errors.UNAUTHORIZED({ data: { reason: 'missing-session' } });
    }

    tx.all(
      queries
        .updateTable('accounts_users')
        .set({
          password_hash: passwordHash,
          password_reset_token: null,
          password_reset_token_expires_at_ms: null,
          password_version: user.password_version + 1,
          updated_at_ms: clock.now(),
        })
        .where('id', '=', actingUserID),
    );

    tx.all(
      queries
        .deleteFrom('accounts_sessions')
        .where('user_id', '=', actingUserID)
        .where('id', '<>', actingSessionID),
    );

    // one that this browser made could still sign in an app
    tx.all(queries.deleteFrom('accounts_app_codes').where('session_id', '=', actingSessionID));

    return { updatedID: user.id };
  });
}
