import type { UserData } from '@vers/accounts-contract';
import type { DB } from '@vers/db';
import type { Kysely } from 'kysely';
import { toUserData } from './to-user-data';

interface ReadUserOpts {
  readonly input: { readonly email?: string | undefined; readonly id?: string | undefined };
}

export async function readUser(db: Kysely<DB>, opts: ReadUserOpts): Promise<UserData | null> {
  const row = await db
    .selectFrom('users')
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
    })
    .executeTakeFirst();

  return row === undefined ? null : toUserData(row);
}
