import { createId } from '@paralleldrive/cuid2';
import type { UserData } from '@vers/accounts-contract';
import type { SQLiteFile } from '@vers/sqlite';
import type { Clock } from '@zgeoff/std';
import { queries } from '../../tables/queries';
import type { FieldConflictPayload } from '../types';
import { toUserData } from './to-user-data';

interface CreateUserOpts {
  readonly errors: {
    readonly CONFLICT: (payload: FieldConflictPayload<'email' | 'username'>) => Error;
  };
  readonly input: {
    readonly email: string;
    readonly name: string;
    readonly password: string;
    readonly username: string;
  };
}

export async function createUser(
  file: SQLiteFile,
  clock: Clock,
  opts: CreateUserOpts,
): Promise<UserData & { passwordVersion: number }> {
  const passwordHash = await Bun.password.hash(opts.input.password, 'argon2id');

  const nowMs = clock.now();

  const row = {
    created_at_ms: nowMs,
    email: opts.input.email,
    id: createId(),
    name: opts.input.name,
    password_hash: passwordHash,
    password_reset_token: null,
    password_reset_token_expires_at_ms: null,
    password_version: 0,
    updated_at_ms: nowMs,
    username: opts.input.username,
  };

  file.run((tx) => {
    const taken = tx.all(
      queries
        .selectFrom('accounts_users')
        .select('email')
        .where((eb) =>
          eb.or([eb('email', '=', opts.input.email), eb('username', '=', opts.input.username)]),
        ),
    );

    if (taken.length > 0) {
      const field = taken.some((user) => user.email === opts.input.email) ? 'email' : 'username';

      throw opts.errors.CONFLICT({ data: { field } });
    }

    tx.all(queries.insertInto('accounts_users').values(row));
  });

  return { ...toUserData(row), passwordVersion: row.password_version };
}
