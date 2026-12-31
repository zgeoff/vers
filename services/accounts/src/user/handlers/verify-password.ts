import type { VerifyPasswordOutput } from '@vers/accounts-contract';
import type { SQLiteFile } from '@vers/sqlite';
import type { Clock } from '@zgeoff/std';
import { queries } from '../../tables/queries';
import { recordWrongPassword } from '../metrics/record-wrong-password';

// verified against on every miss so an unknown email or unset password takes as long as a real
// check; skipping the hash there would let response timing reveal which emails have accounts
const DUMMY_HASH =
  '$argon2id$v=19$m=65536,t=2,p=1$HcnWDKgn0Ge+fMLfUNLxdQyZQP62cm11r4tp2hS9GwE$jcksXM4djDmS+FjzQVmKOHr/5+J1lvSh1lPjUesXBco';

interface VerifyPasswordOpts {
  readonly input: { readonly email: string; readonly password: string };
}

export async function verifyPassword(
  file: SQLiteFile,
  clock: Clock,
  opts: VerifyPasswordOpts,
): Promise<VerifyPasswordOutput> {
  const [row] = file.read(
    queries
      .selectFrom('accounts_users')
      .select(['id', 'password_hash', 'password_version'])
      .where('email', '=', opts.input.email),
  );

  if (row === undefined || row.password_hash === null) {
    await Bun.password.verify(opts.input.password, DUMMY_HASH);

    recordWrongPassword();

    return { success: false };
  }

  const storedHash = row.password_hash;

  const isValid = await Bun.password.verify(opts.input.password, storedHash);

  if (!isValid) {
    recordWrongPassword();

    return { success: false };
  }

  if (storedHash.startsWith('$2')) {
    const passwordHash = await Bun.password.hash(opts.input.password, 'argon2id');

    file.run((tx) => {
      tx.all(
        queries
          .updateTable('accounts_users')
          .set({ password_hash: passwordHash, updated_at_ms: clock.now() })
          .where('id', '=', row.id)
          .where('password_hash', '=', storedHash),
      );
    });
  }

  return { passwordVersion: row.password_version, success: true, userID: row.id };
}
