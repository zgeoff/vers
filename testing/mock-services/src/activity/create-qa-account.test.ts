import { expect, test } from 'bun:test';
import { call } from '@orpc/server';
import { createQAAccount } from './create-qa-account';

test('it stores a QA avatar at the requested level', async () => {
  const account = await call(
    createQAAccount,
    { level: 4, runs: 1, user: 'qa-heron', userID: 'user_1' },
    { context: { actingUserID: null } },
  );

  expect(account).toStrictEqual({
    avatar: { id: expect.toBeString(), level: 4, name: 'qa-heron', xp: 0 },
    runs: [],
  });
});

test('it refuses a name it already holds with CONFLICT', async () => {
  await call(
    createQAAccount,
    { level: 1, runs: 0, user: 'qa-egret', userID: 'user_1' },
    { context: { actingUserID: null } },
  );

  await expect(
    call(
      createQAAccount,
      { level: 1, runs: 0, user: 'qa-egret', userID: 'user_2' },
      { context: { actingUserID: null } },
    ),
  ).rejects.toMatchObject({ code: 'CONFLICT', data: { field: 'avatarName' } });
});
