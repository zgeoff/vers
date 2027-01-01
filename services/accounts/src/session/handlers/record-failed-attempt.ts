import type { SQLiteFile } from '@vers/sqlite';
import type { Clock } from '@zgeoff/std';
import { queries } from '../../tables/queries';
import { MAX_TRANSACTION_ATTEMPTS } from '../constants';
import { recordFailedAttempt as recordFailedAttemptMetric } from '../metrics/record-failed-attempt';
import type { EmptyErrorPayload } from '../types';

interface RecordFailedAttemptOpts {
  readonly errors: {
    readonly NOT_FOUND: (payload: EmptyErrorPayload) => Error;
  };
  readonly input: { readonly id: string };
}

export function recordFailedAttempt(
  file: SQLiteFile,
  clock: Clock,
  opts: RecordFailedAttemptOpts,
): { attemptsRemaining: number } {
  recordFailedAttemptMetric();

  return file.run((tx) => {
    const [row] = tx.all(
      queries
        .selectFrom('accounts_pending_transactions')
        .select('attempts')
        .where('id', '=', opts.input.id)
        .where('expires_at_ms', '>', clock.now()),
    );

    if (row === undefined) {
      throw opts.errors.NOT_FOUND({ data: {} });
    }

    const attempts = row.attempts + 1;

    if (attempts >= MAX_TRANSACTION_ATTEMPTS) {
      tx.all(queries.deleteFrom('accounts_pending_transactions').where('id', '=', opts.input.id));

      return { attemptsRemaining: 0 };
    }

    tx.all(
      queries
        .updateTable('accounts_pending_transactions')
        .set({ attempts })
        .where('id', '=', opts.input.id),
    );

    return { attemptsRemaining: MAX_TRANSACTION_ATTEMPTS - attempts };
  });
}
