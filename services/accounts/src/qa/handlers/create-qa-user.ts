import type { QAUserData } from '@vers/accounts-contract';
import type { SQLiteFile } from '@vers/sqlite';
import type { Clock } from '@zgeoff/std';
import { createUserRow } from '../../user/handlers/create-user-row';
import { writeNewUser } from '../../user/handlers/write-new-user';
import type { FieldConflictPayload, NewUser } from '../../user/types';
import { buildAuthenticatorURI } from '../../verification/handlers/build-authenticator-uri';
import { createVerificationRow } from '../../verification/handlers/create-verification-row';
import { writeNewVerification } from '../../verification/handlers/write-new-verification';

interface CreateQAUserOpts {
  readonly errors: {
    readonly CONFLICT: (payload: FieldConflictPayload<'email' | 'username'>) => Error;
  };
  readonly input: NewUser & { readonly twoFactor: boolean };
}

export async function createQAUser(
  file: SQLiteFile,
  clock: Clock,
  opts: CreateQAUserOpts,
): Promise<QAUserData> {
  const user = await createUserRow(opts.input, clock.now());

  const twoFactor = opts.input.twoFactor
    ? await createVerificationRow({ target: user.id, type: '2fa' }, clock.now())
    : null;

  return file.run((tx) => {
    writeNewUser(tx, user, opts.errors);

    if (twoFactor === null) {
      return { id: user.id, twoFactor: null };
    }

    const stored = writeNewVerification(tx, twoFactor.row);

    return {
      id: user.id,
      twoFactor: { secret: stored.secret, uri: buildAuthenticatorURI(stored) },
    };
  });
}
