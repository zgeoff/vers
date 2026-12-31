import type { DB } from '@vers/db';
import type { Kysely } from 'kysely';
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
  db: Kysely<DB>,
  opts: ChangePasswordOpts,
): Promise<{ updatedID: string }> {
  const actingSessionID = opts.context.actingSessionID;
  const actingUserID = opts.context.actingUserID;

  if (actingUserID === null || actingSessionID === null) {
    throw opts.errors.UNAUTHORIZED({ data: { reason: 'missing-session' } });
  }

  const passwordHash = await Bun.password.hash(opts.input.password, 'argon2id');

  const row = await db.transaction().execute(async (trx) => {
    const updated = await trx
      .updateTable('users')
      .set((eb) => ({
        passwordHash,
        passwordResetToken: null,
        passwordResetTokenExpiresAt: null,
        passwordVersion: eb('passwordVersion', '+', 1),
      }))
      .where('id', '=', actingUserID)
      .where('passwordVersion', '=', opts.input.passwordVersion)
      .returning('id as updatedId')
      .executeTakeFirst();

    if (updated !== undefined) {
      // a statement sees only the rows committed before it starts, so one statement that waited for
      // the row's lock would miss the session whose insert held it; this one starts after the wait
      await trx
        .deleteFrom('sessions')
        .where('userId', '=', actingUserID)
        .where('id', '<>', actingSessionID)
        .execute();

      const kept = await trx
        .selectFrom('sessions')
        .select('id')
        .where('id', '=', actingSessionID)
        .where('userId', '=', actingUserID)
        .where('verified', '=', true)
        .executeTakeFirst();

      if (kept === undefined) {
        throw opts.errors.UNAUTHORIZED({ data: { reason: 'missing-session' } });
      }
    }

    return updated;
  });

  if (row !== undefined) {
    return { updatedID: row.updatedId };
  }

  const existing = await db
    .selectFrom('users')
    .select('id')
    .where('id', '=', actingUserID)
    .executeTakeFirst();

  if (existing === undefined) {
    throw opts.errors.NOT_FOUND({ data: {} });
  }

  throw opts.errors.PASSWORD_CHANGED({ data: {} });
}
