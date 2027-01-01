import type { SecureAction } from '@vers/accounts-contract';
import type { SQLiteFile } from '@vers/sqlite';
import type { Clock } from '@zgeoff/std';
import { queries } from '../../tables/queries';
import { buildGrantTokenHash } from '../build-grant-token-hash';
import { recordGrantRefused } from '../metrics/record-grant-refused';

interface ConsumeGrantOpts {
  readonly input: {
    readonly action: SecureAction;
    readonly sessionID: null | string;
    readonly target: string;
    readonly token: string;
  };
}

export function consumeGrant(
  file: SQLiteFile,
  clock: Clock,
  opts: ConsumeGrantOpts,
): { consumed: boolean } {
  const consumed = file.run((tx) =>
    tx.all(
      queries
        .deleteFrom('accounts_step_up_grants')
        .where('token_hash', '=', buildGrantTokenHash(opts.input.token))
        .where('action', '=', opts.input.action)
        .where('target', '=', opts.input.target)
        .where('session_id', 'is', opts.input.sessionID)
        .where('expires_at_ms', '>', clock.now())
        .returning('token_hash'),
    ),
  );

  if (consumed.length === 0) {
    recordGrantRefused();

    return { consumed: false };
  }

  return { consumed: true };
}
