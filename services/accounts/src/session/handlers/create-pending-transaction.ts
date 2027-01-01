import type { PendingTransactionData, SecureAction } from '@vers/accounts-contract';
import type { SQLiteFile } from '@vers/sqlite';
import type { Clock } from '@zgeoff/std';
import { queries } from '../../tables/queries';
import { PENDING_TRANSACTION_TTL } from '../constants';
import type { EmptyErrorPayload } from '../types';
import { toPendingTransactionData } from './to-pending-transaction-data';

interface CreatePendingTransactionOpts {
  readonly errors: {
    readonly CONFLICT: (payload: EmptyErrorPayload) => Error;
  };
  readonly input: {
    readonly action: SecureAction;
    readonly id: string;
    readonly ipAddress: string;
    readonly sessionID: null | string;
    readonly target: string;
  };
}

export function createPendingTransaction(
  file: SQLiteFile,
  clock: Clock,
  opts: CreatePendingTransactionOpts,
): PendingTransactionData {
  const nowMs = clock.now();

  const row = file.run((tx) => {
    tx.all(queries.deleteFrom('accounts_pending_transactions').where('expires_at_ms', '<=', nowMs));

    return tx.all(
      queries
        .insertInto('accounts_pending_transactions')
        .values({
          action: opts.input.action,
          attempts: 0,
          created_at_ms: nowMs,
          expires_at_ms: nowMs + PENDING_TRANSACTION_TTL,
          id: opts.input.id,
          ip_address: opts.input.ipAddress,
          session_id: opts.input.sessionID,
          target: opts.input.target,
        })
        .onConflict((oc) => oc.column('id').doNothing())
        .returningAll(),
    )[0];
  });

  if (row === undefined) {
    throw opts.errors.CONFLICT({ data: {} });
  }

  return toPendingTransactionData(row);
}
