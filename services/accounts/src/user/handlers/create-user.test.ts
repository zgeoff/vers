import { expect, test } from 'bun:test';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { readStoredUser } from '../../test-utils/read-stored-user';

function setupTest() {
  return createTestAccounts();
}

test('it creates a user with an argon2id-hashed password', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  const result = await client.createUser({
    email: 'user@test.com',
    name: 'Test User',
    password: 'password123',
    username: 'test_user',
  });

  expect(result).toStrictEqual({
    createdAt: expect.toBeValidDate(),
    email: 'user@test.com',
    id: expect.toBeString(),
    name: 'Test User',
    passwordVersion: 0,
    updatedAt: expect.toBeValidDate(),
    username: 'test_user',
  });

  expect(readStoredUser(ctx.file, result.id)?.passwordHash).toStartWith('$argon2id$');
});

test('it throws CONFLICT with field email when a user with that email already exists', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await client.createUser({
    email: 'duplicate@test.com',
    name: 'Test User',
    password: 'password123',
    username: 'first_user',
  });

  await expect(
    client.createUser({
      email: 'duplicate@test.com',
      name: 'Another User',
      password: 'password456',
      username: 'second_user',
    }),
  ).rejects.toMatchObject({
    code: 'CONFLICT',
    data: { field: 'email' },
  });
});

test('it throws CONFLICT with field username when a user with that username already exists', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await client.createUser({
    email: 'user1@test.com',
    name: 'Test User',
    password: 'password123',
    username: 'duplicate_user',
  });

  await expect(
    client.createUser({
      email: 'user2@test.com',
      name: 'Another User',
      password: 'password456',
      username: 'duplicate_user',
    }),
  ).rejects.toMatchObject({
    code: 'CONFLICT',
    data: { field: 'username' },
  });
});
