import { createHash, timingSafeEqual } from 'node:crypto';
import type { SQLiteFile } from '@vers/sqlite';
import type { Clock } from '@zgeoff/std';
import { queries } from '../../tables/queries';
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
  file: SQLiteFile,
  clock: Clock,
  opts: ResetPasswordOpts,
): Promise<Record<string, never>> {
  const [user] = file.read(
    queries
      .selectFrom('accounts_users')
      .select(['password_reset_token', 'password_reset_token_expires_at_ms'])
      .where('id', '=', opts.input.id),
  );

  if (user === undefined) {
    throw opts.errors.NOT_FOUND({ data: {} });
  }

  const storedToken = user.password_reset_token;

  if (storedToken === null) {
    throw opts.errors.INVALID_RESET_TOKEN({ data: {} });
  }

  if (
    user.password_reset_token_expires_at_ms !== null &&
    user.password_reset_token_expires_at_ms < clock.now()
  ) {
    throw opts.errors.RESET_TOKEN_EXPIRED({ data: {} });
  }

  const providedTokenHash = createHash('sha256').update(opts.input.resetToken).digest();
  const storedTokenHash = Buffer.from(storedToken, 'hex');

  const tokenMatches =
    providedTokenHash.length === storedTokenHash.length &&
    timingSafeEqual(providedTokenHash, storedTokenHash);

  if (!tokenMatches) {
    throw opts.errors.INVALID_RESET_TOKEN({ data: {} });
  }

  const passwordHash = await Bun.password.hash(opts.input.password, 'argon2id');

  file.run((tx) => {
    // the update matches only while the row still holds the token hash checked above, so of two
    // resets that hash their new passwords at once, the later one finds no match
    const updated = tx.all(
      queries
        .updateTable('accounts_users')
        .set((eb) => ({
          password_hash: passwordHash,
          password_reset_token: null,
          password_reset_token_expires_at_ms: null,
          password_version: eb('password_version', '+', 1),
          updated_at_ms: clock.now(),
        }))
        .where('id', '=', opts.input.id)
        .where('password_reset_token', '=', storedToken)
        .returning('id'),
    );

    if (updated.length === 0) {
      throw opts.errors.INVALID_RESET_TOKEN({ data: {} });
    }

    tx.all(queries.deleteFrom('accounts_sessions').where('user_id', '=', opts.input.id));
  });

  return {};
}
