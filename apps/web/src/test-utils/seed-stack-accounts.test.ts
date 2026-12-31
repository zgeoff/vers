import { expect, test } from 'bun:test';
import { createTestDB, createTestTemplate, resolveTestDBTarget } from '@vers/db/test-support';
import * as mockDB from '@vers/mock-services/db';
import { parseServicePrivateKey } from '@vers/service-auth';
import invariant from 'tiny-invariant';
import { SERVICE_URLS } from '../lib/rpc/service-urls';
import { env } from '../server/env';
import { seedStackAccounts } from './seed-stack-accounts';

async function setupTest() {
  await createTestTemplate(resolveTestDBTarget());

  const testDB = await createTestDB();

  return {
    accountsURL: SERVICE_URLS.accounts,
    db: testDB.db,
    privateKey: await parseServicePrivateKey(env.SERVICE_AUTH_PRIVATE_KEY),
    testDB,
  };
}

test('it creates a user, an avatar and an active avatar for an account with an avatar', async () => {
  const ctx = await setupTest();

  await using _testDB = ctx.testDB;

  await seedStackAccounts(ctx, [
    {
      avatarName: 'Seed Avatar',
      email: 'seed-one@example.test',
      name: 'Seed One',
      password: 'a-long-test-password',
      username: 'seed-one',
    },
  ]);

  const user = mockDB.userCollection.findFirst((query) =>
    query.where({ email: 'seed-one@example.test' }),
  );

  invariant(user !== undefined, 'the accounts service has the seeded user');

  const avatars = await ctx.db.selectFrom('avatars').select(['id', 'name', 'userId']).execute();

  const activeAvatars = await ctx.db
    .selectFrom('activeAvatars')
    .select(['avatarId', 'userId'])
    .execute();

  expect(user.name).toBe('Seed One');

  expect(avatars).toStrictEqual([
    { id: expect.toBeString(), name: 'Seed Avatar', userId: user.id },
  ]);

  expect(activeAvatars).toMatchObject([{ avatarId: avatars[0]?.id, userId: user.id }]);
});

test('it writes no avatar for an account without an avatar name', async () => {
  const ctx = await setupTest();

  await using _testDB = ctx.testDB;

  await seedStackAccounts(ctx, [
    {
      avatarName: null,
      email: 'seed-three@example.test',
      name: 'Seed Three',
      password: 'a-long-test-password',
      username: 'seed-three',
    },
  ]);

  const avatars = await ctx.db.selectFrom('avatars').selectAll().execute();
  const activeAvatars = await ctx.db.selectFrom('activeAvatars').selectAll().execute();

  expect([avatars, activeAvatars]).toStrictEqual([[], []]);
});

test('it seeds every account it is given', async () => {
  const ctx = await setupTest();

  await using _testDB = ctx.testDB;

  await seedStackAccounts(ctx, [
    {
      avatarName: 'First Avatar',
      email: 'first@example.test',
      name: 'First',
      password: 'a-long-test-password',
      username: 'first',
    },
    {
      avatarName: 'Second Avatar',
      email: 'second@example.test',
      name: 'Second',
      password: 'a-long-test-password',
      username: 'second',
    },
  ]);

  const avatars = await ctx.db.selectFrom('avatars').select('name').orderBy('name').execute();

  expect(avatars).toStrictEqual([{ name: 'First Avatar' }, { name: 'Second Avatar' }]);
});
