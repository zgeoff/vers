import type { SQLiteFile } from '@vers/sqlite';
import { queries } from '../../tables/queries';

interface RemoveQAUserOpts {
  readonly input: { readonly email: string };
}

export function removeQAUser(file: SQLiteFile, opts: RemoveQAUserOpts): { removed: boolean } {
  return file.run((tx) => {
    const [user] = tx.all(
      queries
        .deleteFrom('accounts_users')
        .where('email', '=', opts.input.email)
        .returning(['email', 'id']),
    );

    if (user === undefined) {
      return { removed: false };
    }

    const targets = [user.id, user.email];

    tx.all(queries.deleteFrom('accounts_verifications').where('target', 'in', targets));
    tx.all(queries.deleteFrom('accounts_pending_transactions').where('target', 'in', targets));
    tx.all(queries.deleteFrom('accounts_step_up_grants').where('target', 'in', targets));

    return { removed: true };
  });
}
