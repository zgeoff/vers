import type { VerificationType } from '@vers/accounts-contract';
import type { SQLiteFile } from '@vers/sqlite';
import { queries } from '../../tables/queries';
import type { EmptyErrorPayload } from '../types';

interface UpdateVerificationOpts {
  readonly errors: {
    readonly NOT_FOUND: (payload: EmptyErrorPayload) => Error;
  };
  readonly input: { readonly id: string; readonly type?: VerificationType | undefined };
}

export function updateVerification(
  file: SQLiteFile,
  opts: UpdateVerificationOpts,
): { updatedID: string } {
  return file.run((tx) => {
    const [row] = tx.all(
      queries
        .selectFrom('accounts_verifications')
        .select(['id', 'type'])
        .where('id', '=', opts.input.id),
    );

    if (row === undefined) {
      throw opts.errors.NOT_FOUND({ data: {} });
    }

    tx.all(
      queries
        .updateTable('accounts_verifications')
        .set({ type: opts.input.type ?? row.type })
        .where('id', '=', row.id),
    );

    return { updatedID: row.id };
  });
}
