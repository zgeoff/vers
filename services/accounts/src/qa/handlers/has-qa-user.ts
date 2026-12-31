import { QAEmailSchema } from '@vers/accounts-contract';
import type { SQLiteFile } from '@vers/sqlite';
import { queries } from '../../tables/queries';

interface HasQAUserOpts {
  readonly input: { readonly id: string };
}

export function hasQAUser(file: SQLiteFile, opts: HasQAUserOpts): boolean {
  const [user] = file.read(
    queries.selectFrom('accounts_users').select('email').where('id', '=', opts.input.id),
  );

  return user !== undefined && QAEmailSchema.safeParse(user.email).success;
}
