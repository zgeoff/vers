import { createHash } from 'node:crypto';
import { faker } from '@faker-js/faker';
import { createId } from '@paralleldrive/cuid2';
import { queries } from '../tables/queries';
import type { StoredUser, TestFileDeps } from './types';

export interface SeedUserInput extends Partial<
  Omit<StoredUser, 'passwordHash' | 'passwordResetToken'>
> {
  readonly password?: string | null;
  readonly passwordAlgorithm?: 'argon2id' | 'bcrypt';
  readonly resetToken?: string;
}

interface SeededUser {
  readonly resetToken: string | undefined;
  readonly user: StoredUser;
}

export async function seedUser(deps: TestFileDeps, input: SeedUserInput = {}): Promise<SeededUser> {
  const { password = 'password123', passwordAlgorithm, resetToken, ...overrides } = input;

  const now = new Date();

  const user = {
    createdAt: now,
    email: faker.internet.email(),
    id: createId(),
    name: faker.person.fullName(),
    passwordHash: password === null ? null : await hashPassword(password, passwordAlgorithm),
    passwordResetToken:
      resetToken === undefined ? null : createHash('sha256').update(resetToken).digest('hex'),
    passwordResetTokenExpiresAt: null,
    passwordVersion: 0,
    updatedAt: now,
    username: faker.internet.username(),
    ...overrides,
  };

  deps.file.run((tx) => {
    tx.all(
      queries.insertInto('accounts_users').values({
        created_at_ms: user.createdAt.getTime(),
        email: user.email,
        id: user.id,
        name: user.name,
        password_hash: user.passwordHash,
        password_reset_token: user.passwordResetToken,
        password_reset_token_expires_at_ms: user.passwordResetTokenExpiresAt?.getTime() ?? null,
        password_version: user.passwordVersion,
        updated_at_ms: user.updatedAt.getTime(),
        username: user.username,
      }),
    );
  });

  return { resetToken, user };
}

const LEGACY_BCRYPT_COST_FACTOR = 12;

function hashPassword(password: string, algorithm: SeedUserInput['passwordAlgorithm']) {
  return algorithm === 'bcrypt'
    ? Bun.password.hash(password, { algorithm: 'bcrypt', cost: LEGACY_BCRYPT_COST_FACTOR })
    : Bun.password.hash(password, { algorithm: 'argon2id' });
}
