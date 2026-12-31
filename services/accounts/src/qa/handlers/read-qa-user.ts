import type { SQLiteFile } from '@vers/sqlite';
import { queries } from '../../tables/queries';

interface ReadQAUserOpts {
  readonly input: { readonly email: string };
}

export function readQAUser(file: SQLiteFile, opts: ReadQAUserOpts): { id: string } | null {
  const [user] = file.read(
    queries.selectFrom('accounts_users').select('id').where('email', '=', opts.input.email),
  );

  return user ?? null;
}
