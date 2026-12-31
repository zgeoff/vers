import type { SQLiteFile } from '@vers/sqlite';
import { queries } from '../../tables/queries';
import { MAX_TRANSACTION_ATTEMPTS } from '../constants';
import type { EmptyErrorPayload } from '../types';

interface ReserveAttemptOpts {
  readonly errors: {
    readonly NOT_FOUND: (payload: EmptyErrorPayload) => Error;
  };
  readonly input: { readonly id: string };
}

interface ReserveAttemptDeps {
  readonly now: () => Date;
}

export function reserveAttempt(
  file: SQLiteFile,
  deps: ReserveAttemptDeps,
  opts: ReserveAttemptOpts,
): { attemptsRemaining: number } {
  // The row stays at the cap: the last reserved attempt may still carry the correct code, which
  // consumes it.
  const reserved = file.run(
    (tx) =>
      tx.all(
        queries
          .updateTable('accounts_pending_transactions')
          .set((eb) => ({ attempts: eb('attempts', '+', 1) }))
          .where('id', '=', opts.input.id)
          .where('expires_at_ms', '>', deps.now().getTime())
          .where('attempts', '<', MAX_TRANSACTION_ATTEMPTS)
          .returning('attempts'),
      )[0],
  );

  if (reserved === undefined) {
    throw opts.errors.NOT_FOUND({ data: {} });
  }

  return { attemptsRemaining: MAX_TRANSACTION_ATTEMPTS - reserved.attempts };
}
