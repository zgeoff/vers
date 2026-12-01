import { randomInt } from 'node:crypto';
import type { createDB } from '@vers/db';
import type { DemoAccount } from '@vers/mock-services';

export async function seedStackAccounts(
  db: ReturnType<typeof createDB>,
  accounts: ReadonlyArray<DemoAccount>,
): Promise<void> {
  for (const account of accounts) {
    const passwordHash = await Bun.password.hash(account.password, 'argon2id');

    const user = await db
      .insertInto('users')
      .values({
        email: account.email,
        id: crypto.randomUUID(),
        name: account.name,
        passwordHash,
        username: account.username,
      })
      .returning('id')
      .executeTakeFirstOrThrow();

    if (account.avatarName !== null) {
      const avatar = await db
        .insertInto('avatars')
        .values({
          id: crypto.randomUUID(),
          name: account.avatarName,
          seed: randomInt(0, 2 ** 31),
          userId: user.id,
        })
        .returning('id')
        .executeTakeFirstOrThrow();

      await db
        .insertInto('activeAvatars')
        .values({ avatarId: avatar.id, userId: user.id })
        .execute();
    }
  }
}
