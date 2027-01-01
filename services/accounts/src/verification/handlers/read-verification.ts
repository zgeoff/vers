import type { VerificationData, VerificationType } from '@vers/accounts-contract';
import type { SQLiteFile } from '@vers/sqlite';
import type { Clock } from '@zgeoff/std';
import { queries } from '../../tables/queries';
import { toVerificationData } from './to-verification-data';

interface ReadVerificationOpts {
  readonly input: { readonly target: string; readonly type: VerificationType };
}

export function readVerification(
  file: SQLiteFile,
  clock: Clock,
  opts: ReadVerificationOpts,
): VerificationData | null {
  const [row] = file.read(
    queries
      .selectFrom('accounts_verifications')
      .selectAll()
      .where('type', '=', opts.input.type)
      .where('target', '=', opts.input.target),
  );

  if (row === undefined) {
    return null;
  }

  if (row.expires_at_ms !== null && row.expires_at_ms < clock.now()) {
    file.run((tx) => {
      tx.all(queries.deleteFrom('accounts_verifications').where('id', '=', row.id));
    });

    return null;
  }

  return toVerificationData(row);
}
