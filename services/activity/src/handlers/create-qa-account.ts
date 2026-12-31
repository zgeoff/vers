import { randomInt } from 'node:crypto';
import type { CreateQAAccountInput, QAAccount } from '@vers/contract-activity';
import { createGenesisSeed } from '@vers/contract-activity';
import type { SecretRef } from '@vers/contract-keys';
import type { DB } from '@vers/db';
import { applyQASeed, parseQAUser } from '@vers/qa-account';
import type { Kysely } from 'kysely';
import { readAvatarKeys } from '../read-avatar-keys';
import type { KeysClient, QAAccountConflictPayload, QAAccountNameInvalidPayload } from '../types';

interface CreateQAAccountDeps {
  readonly db: Kysely<DB>;
  readonly keysClient: KeysClient;
  readonly keyVersion: number;
  readonly secretRef: SecretRef;
  readonly secretVersion: number;
}

interface CreateQAAccountOpts {
  readonly errors: {
    readonly CONFLICT: (payload: QAAccountConflictPayload) => Error;
    readonly QA_ACCOUNT_NAME_INVALID: (payload: QAAccountNameInvalidPayload) => Error;
  };
  readonly input: CreateQAAccountInput;
}

export async function createQAAccount(
  deps: Readonly<CreateQAAccountDeps>,
  opts: CreateQAAccountOpts,
): Promise<QAAccount> {
  const parsed = parseQAUser(opts.input.user);

  if (parsed.kind === 'refused') {
    throw opts.errors.QA_ACCOUNT_NAME_INVALID({ data: { reason: parsed.reason } });
  }

  const outcome = await applyQASeed(
    {
      db: deps.db,
      readAvatarKeys: (avatarID) =>
        readAvatarKeys(deps.keysClient, {
          avatarID,
          keyVersion: deps.keyVersion,
          secretRef: deps.secretRef,
          secretVersion: deps.secretVersion,
        }),
    },
    {
      avatarName: parsed.user.avatarName,
      entropy: { genesisSeed: createGenesisSeed(), userSeed: randomInt(0, 2 ** 31) },
      keyVersion: deps.keyVersion,
      level: opts.input.level,
      now: new Date(),
      runs: opts.input.runs,
      secretRef: deps.secretRef,
      secretVersion: deps.secretVersion,
      userID: opts.input.userID,
    },
  );

  if (outcome.kind === 'avatar-name-taken') {
    throw opts.errors.CONFLICT({ data: { field: 'avatarName' } });
  }

  return outcome.account;
}
