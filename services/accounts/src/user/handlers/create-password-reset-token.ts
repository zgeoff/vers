import { createHash, randomBytes } from 'node:crypto';
import type { SQLiteFile } from '@vers/sqlite';
import type { Clock } from '@zgeoff/std';
import { queries } from '../../tables/queries';
import type { EmptyErrorPayload } from '../types';

const RESET_TOKEN_TTL_MS = 10 * 60 * 1000;

interface CreatePasswordResetTokenOpts {
  readonly errors: {
    readonly NOT_FOUND: (payload: EmptyErrorPayload) => Error;
    readonly PASSWORD_NOT_SET: (payload: EmptyErrorPayload) => Error;
  };
  readonly input: { readonly id: string };
}

export function createPasswordResetToken(
  file: SQLiteFile,
  clock: Clock,
  opts: CreatePasswordResetTokenOpts,
): { resetToken: string } {
  const resetToken = randomBytes(32).toString('hex');
  const passwordResetToken = createHash('sha256').update(resetToken).digest('hex');
  const nowMs = clock.now();

  return file.run((tx) => {
    const [user] = tx.all(
      queries.selectFrom('accounts_users').select('password_hash').where('id', '=', opts.input.id),
    );

    if (user === undefined) {
      throw opts.errors.NOT_FOUND({ data: {} });
    }

    if (user.password_hash === null) {
      throw opts.errors.PASSWORD_NOT_SET({ data: {} });
    }

    tx.all(
      queries
        .updateTable('accounts_users')
        .set({
          password_reset_token: passwordResetToken,
          password_reset_token_expires_at_ms: nowMs + RESET_TOKEN_TTL_MS,
          updated_at_ms: nowMs,
        })
        .where('id', '=', opts.input.id),
    );

    return { resetToken };
  });
}
