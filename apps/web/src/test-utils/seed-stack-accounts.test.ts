import { expect, test } from 'bun:test';
import { createTestDB, createTestTemplate, resolveTestDBTarget } from '@vers/db/test-support';
import invariant from 'tiny-invariant';
import { seedStackAccounts } from './seed-stack-accounts';

async function setupTest() {
  await createTestTemplate(resolveTestDBTarget());

  const testDB = await createTestDB();

  return { db: testDB.db, testDB };
}

test('it writes a user, an avatar and an active avatar for an account with an avatar', async () => {
  const ctx = await setupTest();

  await using _testDB = ctx.testDB;

  await seedStackAccounts(ctx.db, [
    {
      avatarName: 'Seed Avatar',
      email: 'seed-one@example.test',
      name: 'Seed One',
      password: 'a-long-test-password',
      username: 'seed-one',
    },
  ]);

  const user = await ctx.db
    .selectFrom('users')
    .selectAll()
    .where('username', '=', 'seed-one')
    .executeTakeFirstOrThrow();

  const avatar = await ctx.db
    .selectFrom('avatars')
    .selectAll()
    .where('userId', '=', user.id)
    .executeTakeFirstOrThrow();

  const active = await ctx.db
    .selectFrom('activeAvatars')
    .selectAll()
    .where('userId', '=', user.id)
    .executeTakeFirstOrThrow();

  expect(user).toMatchObject({ email: 'seed-one@example.test', name: 'Seed One' });
  expect(avatar).toMatchObject({ name: 'Seed Avatar', userId: user.id });
  expect(active).toMatchObject({ avatarId: avatar.id, userId: user.id });
});

test('it hashes the password so it can be verified against the stored hash', async () => {
  const ctx = await setupTest();

  await using _testDB = ctx.testDB;

  await seedStackAccounts(ctx.db, [
    {
      avatarName: null,
      email: 'seed-two@example.test',
      name: 'Seed Two',
      password: 'another-test-password',
      username: 'seed-two',
    },
  ]);

  const user = await ctx.db
    .selectFrom('users')
    .select('passwordHash')
    .where('username', '=', 'seed-two')
    .executeTakeFirstOrThrow();

  invariant(user.passwordHash !== null, 'a seeded account stores a password hash');

  const verified = await Bun.password.verify('another-test-password', user.passwordHash);

  expect(verified).toBeTrue();
});

test('it writes no avatar for an account without an avatar name', async () => {
  const ctx = await setupTest();

  await using _testDB = ctx.testDB;

  await seedStackAccounts(ctx.db, [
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

  await seedStackAccounts(ctx.db, [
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

  const users = await ctx.db.selectFrom('users').select('username').orderBy('username').execute();

  expect(users).toStrictEqual([{ username: 'first' }, { username: 'second' }]);
});
