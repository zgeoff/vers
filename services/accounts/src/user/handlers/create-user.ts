import type { UserData } from '@vers/accounts-contract';
import type { SQLiteFile } from '@vers/sqlite';
import type { Clock } from '@zgeoff/std';
import type { FieldConflictPayload, NewUser } from '../types';
import { createUserRow } from './create-user-row';
import { toUserData } from './to-user-data';
import { writeNewUser } from './write-new-user';

interface CreateUserOpts {
  readonly errors: {
    readonly CONFLICT: (payload: FieldConflictPayload<'email' | 'username'>) => Error;
  };
  readonly input: NewUser;
}

export async function createUser(
  file: SQLiteFile,
  clock: Clock,
  opts: CreateUserOpts,
): Promise<UserData & { passwordVersion: number }> {
  const row = await createUserRow(opts.input, clock.now());

  file.run((tx) => {
    writeNewUser(tx, row, opts.errors);
  });

  return { ...toUserData(row), passwordVersion: row.password_version };
}
