import type { UserData } from '@vers/accounts-contract';
import type { SQLiteFile } from '@vers/sqlite';
import { queries } from '../../tables/queries';
import { toUserData } from './to-user-data';

interface ReadUserOpts {
  readonly input: { readonly email?: string | undefined; readonly id?: string | undefined };
}

export function readUser(file: SQLiteFile, opts: ReadUserOpts): UserData | null {
  const [row] = file.read(
    queries
      .selectFrom('accounts_users')
      .selectAll()
      .where((eb) => {
        const conditions = [];

        if (opts.input.email !== undefined) {
          conditions.push(eb('email', '=', opts.input.email));
        }

        if (opts.input.id !== undefined) {
          conditions.push(eb('id', '=', opts.input.id));
        }

        return eb.or(conditions);
      }),
  );

  return row === undefined ? null : toUserData(row);
}
