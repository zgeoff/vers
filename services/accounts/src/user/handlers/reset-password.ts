import { createHash, timingSafeEqual } from 'node:crypto';
import type { DB } from '@vers/db';
import type { Kysely } from 'kysely';
import type { EmptyErrorPayload } from '../types';

interface ResetPasswordOpts {
  readonly errors: {
    readonly INVALID_RESET_TOKEN: (payload: EmptyErrorPayload) => Error;
    readonly NOT_FOUND: (payload: EmptyErrorPayload) => Error;
    readonly RESET_TOKEN_EXPIRED: (payload: EmptyErrorPayload) => Error;
  };
  readonly input: { readonly id: string; readonly password: string; readonly resetToken: string };
}

export async function resetPassword(
  db: Kysely<DB>,
  opts: ResetPasswordOpts,
): Promise<Record<string, never>> {
  const user = await db
    .selectFrom('users')
    .select(['passwordResetToken', 'passwordResetTokenExpiresAt'])
    .where('id', '=', opts.input.id)
    .executeTakeFirst();

  if (user === undefined) {
    throw opts.errors.NOT_FOUND({ data: {} });
  }

  if (user.passwordResetToken === null) {
    throw opts.errors.INVALID_RESET_TOKEN({ data: {} });
  }

  if (user.passwordResetTokenExpiresAt !== null && user.passwordResetTokenExpiresAt < new Date()) {
    throw opts.errors.RESET_TOKEN_EXPIRED({ data: {} });
  }

  const providedTokenHash = createHash('sha256').update(opts.input.resetToken).digest();
  const storedTokenHash = Buffer.from(user.passwordResetToken, 'hex');

  const tokenMatches =
    providedTokenHash.length === storedTokenHash.length &&
    timingSafeEqual(providedTokenHash, storedTokenHash);

  if (!tokenMatches) {
    throw opts.errors.INVALID_RESET_TOKEN({ data: {} });
  }

  const passwordHash = await Bun.password.hash(opts.input.password, 'argon2id');

  return db.transaction().execute(async (trx) => {
    // the update locks the account's row, and matches only while the row still holds the token
    // hash validated above, so a concurrent reset that consumed the token first leaves no match
    const updated = await trx
      .updateTable('users')
      .set((eb) => ({
        passwordHash,
        passwordResetToken: null,
        passwordResetTokenExpiresAt: null,
        passwordVersion: eb('passwordVersion', '+', 1),
      }))
      .where('id', '=', opts.input.id)
      .where('passwordResetToken', '=', user.passwordResetToken)
      .returning('id')
      .executeTakeFirst();

    if (updated === undefined) {
      throw opts.errors.INVALID_RESET_TOKEN({ data: {} });
    }

    // a statement sees only the rows committed before it starts, so one statement that waited for
    // the row's lock would miss the session whose insert held it; this one starts after the wait
    await trx.deleteFrom('sessions').where('userId', '=', opts.input.id).execute();

    return {};
  });
}
