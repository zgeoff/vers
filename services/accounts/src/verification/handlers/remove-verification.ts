import type { SQLiteFile } from '@vers/sqlite';
import { queries } from '../../tables/queries';
import type { EmptyErrorPayload } from '../types';

interface RemoveVerificationOpts {
  readonly errors: {
    readonly NOT_FOUND: (payload: EmptyErrorPayload) => Error;
  };
  readonly input: { readonly id: string };
}

export function removeVerification(
  file: SQLiteFile,
  opts: RemoveVerificationOpts,
): { deletedID: string } {
  const row = file.run(
    (tx) =>
      tx.all(
        queries
          .deleteFrom('accounts_verifications')
          .where('id', '=', opts.input.id)
          .returning('id'),
      )[0],
  );

  if (row === undefined) {
    throw opts.errors.NOT_FOUND({ data: {} });
  }

  return { deletedID: row.id };
}
