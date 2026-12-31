import type { QAUserData } from '@vers/accounts-contract';
import type { SQLiteFile } from '@vers/sqlite';
import type { Clock } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import { queries } from '../../tables/queries';
import { createUser } from '../../user/handlers/create-user';
import type { FieldConflictPayload } from '../../user/types';
import { buildAuthenticatorURI } from '../../verification/handlers/build-authenticator-uri';
import { createVerification } from '../../verification/handlers/create-verification';

interface CreateQAUserOpts {
  readonly errors: {
    readonly CONFLICT: (payload: FieldConflictPayload<'email' | 'username'>) => Error;
  };
  readonly input: {
    readonly email: string;
    readonly name: string;
    readonly password: string;
    readonly twoFactor: boolean;
    readonly username: string;
  };
}

export async function createQAUser(
  file: SQLiteFile,
  clock: Clock,
  opts: CreateQAUserOpts,
): Promise<QAUserData> {
  const user = await createUser(file, clock, opts);

  return {
    id: user.id,
    twoFactor: opts.input.twoFactor ? await createTwoFactor(file, user.id) : null,
  };
}

async function createTwoFactor(
  file: SQLiteFile,
  userID: string,
): Promise<NonNullable<QAUserData['twoFactor']>> {
  const verification = await createVerification(file, { input: { target: userID, type: '2fa' } });

  const [row] = file.read(
    queries.selectFrom('accounts_verifications').selectAll().where('id', '=', verification.id),
  );

  invariant(row, 'a verification is stored before its creation resolves');

  return { secret: row.secret, uri: buildAuthenticatorURI(row) };
}
