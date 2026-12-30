import type { DB } from '@vers/db';
import type { Kysely } from 'kysely';
import { sql } from 'kysely';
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

export async function reserveAttempt(
  db: Kysely<DB>,
  deps: ReserveAttemptDeps,
  opts: ReserveAttemptOpts,
): Promise<{ attemptsRemaining: number }> {
  // Postgres re-checks the predicate under the row lock, so concurrent calls never pass the cap.
  // The row stays at the cap: the last reserved attempt may still carry the correct code, which
  // consumes it.
  const reserved = await db
    .updateTable('pendingTransactions')
    .set({ attempts: sql`attempts + 1` })
    .where('id', '=', opts.input.id)
    .where('expiresAt', '>', deps.now())
    .where('attempts', '<', MAX_TRANSACTION_ATTEMPTS)
    .returning('attempts')
    .executeTakeFirst();

  if (reserved === undefined) {
    throw opts.errors.NOT_FOUND({ data: {} });
  }

  return { attemptsRemaining: MAX_TRANSACTION_ATTEMPTS - reserved.attempts };
}
