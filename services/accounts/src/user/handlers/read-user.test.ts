import { expect, test } from 'bun:test';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { seedUser } from '../../test-utils/seed-user';

function setupTest() {
  return createTestAccounts();
}

test('it gets a user by id', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const client = ctx.createClient().user;

  const result = await client.getUser({ id: created.user.id });

  expect(result).toStrictEqual({
    createdAt: created.user.createdAt,
    email: created.user.email,
    id: created.user.id,
    name: created.user.name,
    updatedAt: created.user.updatedAt,
    username: created.user.username,
  });
});

test('it gets a user by email', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);

  const client = ctx.createClient().user;

  const result = await client.getUser({ email: created.user.email });

  expect(result?.id).toBe(created.user.id);
});

test('it returns null for a non-existent user', async () => {
  await using ctx = await setupTest();

  const client = ctx.createClient().user;

  const result = await client.getUser({ id: 'non-existent-id' });

  expect(result).toBeNull();
});

test('it returns null when neither id nor email is provided', async () => {
  await using ctx = await setupTest();

  await seedUser(ctx);

  const client = ctx.createClient().user;

  const result = await client.getUser({});

  expect(result).toBeNull();
});
