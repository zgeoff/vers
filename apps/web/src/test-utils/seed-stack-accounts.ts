import { randomInt } from 'node:crypto';
import type { AccountsContract } from '@vers/accounts-contract';
import type { createDB } from '@vers/db';
import type { DemoAccount } from '@vers/mock-services';
import { createServiceToken } from '@vers/service-auth';
import { buildRPCTestClient } from '@vers/test-utils';
import type { CryptoKey } from 'jose';

interface StackSeedDeps {
  readonly accountsURL: string;
  readonly db: ReturnType<typeof createDB>;
  readonly privateKey: CryptoKey;
}

export async function seedStackAccounts(
  deps: Readonly<StackSeedDeps>,
  accounts: ReadonlyArray<DemoAccount>,
): Promise<void> {
  for (const [index, account] of accounts.entries()) {
    const token = await createServiceToken({
      audience: 'accounts',
      issuer: 'app-web',
      privateKey: deps.privateKey,
    });

    const client = buildRPCTestClient<AccountsContract>(
      { handle: fetch },
      { token, url: `${deps.accountsURL}/rpc` },
    );

    const user = await client.user.createUser({
      email: account.email,
      name: account.name,
      password: account.password,
      username: `stack_${index}`,
    });

    if (account.avatarName !== null) {
      const avatar = await deps.db
        .insertInto('avatars')
        .values({
          id: crypto.randomUUID(),
          name: account.avatarName,
          seed: randomInt(0, 2 ** 31),
          userId: user.id,
        })
        .returning('id')
        .executeTakeFirstOrThrow();

      await deps.db
        .insertInto('activeAvatars')
        .values({ avatarId: avatar.id, userId: user.id })
        .execute();
    }
  }
}
