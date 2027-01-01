import { randomBytes } from 'node:crypto';
import type { SecureAction } from '@vers/accounts-contract';
import type { SQLiteFile } from '@vers/sqlite';
import type { Clock } from '@zgeoff/std';
import type { AccountsTables } from '../../tables/accounts.generated';
import { queries } from '../../tables/queries';
import { buildGrantTokenHash } from '../build-grant-token-hash';
import { STEP_UP_GRANT_TTL } from '../constants';
import type { EmptyErrorPayload } from '../types';

type MismatchedField = 'action' | 'ipAddress' | 'sessionID' | 'target';

interface TransactionMismatchPayload {
  readonly data: { readonly field: MismatchedField };
}

interface ConsumePendingTransactionInput {
  readonly action: SecureAction;
  readonly id: string;
  readonly ipAddress: string;
  readonly sessionID: null | string;
  readonly target: string;
}

interface ConsumePendingTransactionOpts {
  readonly errors: {
    readonly NOT_FOUND: (payload: EmptyErrorPayload) => Error;
    readonly TRANSACTION_MISMATCH: (payload: TransactionMismatchPayload) => Error;
  };
  readonly input: ConsumePendingTransactionInput;
}

export function consumePendingTransaction(
  file: SQLiteFile,
  clock: Clock,
  opts: ConsumePendingTransactionOpts,
): { token: string } {
  const token = randomBytes(32).toString('base64url');
  const nowMs = clock.now();

  // the refusals are thrown after the transaction, because a throw inside it would bring the
  // removed row back
  const consumed = file.run((tx) => {
    tx.all(queries.deleteFrom('accounts_step_up_grants').where('expires_at_ms', '<=', nowMs));

    const [row] = tx.all(
      queries
        .deleteFrom('accounts_pending_transactions')
        .where('id', '=', opts.input.id)
        .where('expires_at_ms', '>', nowMs)
        .returningAll(),
    );

    if (row === undefined) {
      return { kind: 'missing' } as const;
    }

    const field = findMismatchedField(row, opts.input);

    if (field !== undefined) {
      return { kind: 'mismatch', field } as const;
    }

    tx.all(
      queries.insertInto('accounts_step_up_grants').values({
        action: row.action,
        created_at_ms: nowMs,
        expires_at_ms: nowMs + STEP_UP_GRANT_TTL,
        session_id: row.session_id,
        target: row.target,
        token_hash: buildGrantTokenHash(token),
      }),
    );

    return { kind: 'issued' } as const;
  });

  if (consumed.kind === 'missing') {
    throw opts.errors.NOT_FOUND({ data: {} });
  }

  if (consumed.kind === 'mismatch') {
    throw opts.errors.TRANSACTION_MISMATCH({ data: { field: consumed.field } });
  }

  return { token };
}

function findMismatchedField(
  row: Readonly<AccountsTables['accounts_pending_transactions']>,
  input: ConsumePendingTransactionInput,
): MismatchedField | undefined {
  if (row.action !== input.action) {
    return 'action';
  }

  if (row.target !== input.target) {
    return 'target';
  }

  if (row.ip_address !== input.ipAddress) {
    return 'ipAddress';
  }

  if (row.session_id !== input.sessionID) {
    return 'sessionID';
  }

  return undefined;
}
