import { expect, test } from 'bun:test';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer, createTestDB, createViewer } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { createAccountsService } from '../../create-accounts-service';
import { createIdleEmailQueue } from '../../test-utils/create-idle-email-queue';

async function setupTest() {
  const db = await createTestDB();
  const service = await createAccountsService({ db: db.db, emailQueue: createIdleEmailQueue() });

  return { app: service.app, db: db.db, [Symbol.asyncDispose]: db[Symbol.asyncDispose] };
}

test('it changes the acting user password', async () => {
  await using ctx = await setupTest();

  const viewer = await createViewer({ audience: 'service-accounts', db: ctx.db });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  const result = await client.changePassword({ password: 'newpassword123', passwordVersion: 0 });

  expect(result).toStrictEqual({ updatedID: viewer.user.id });

  const row = await ctx.db
    .selectFrom('users')
    .selectAll()
    .where('id', '=', viewer.user.id)
    .executeTakeFirstOrThrow();

  expect(row.passwordHash).not.toBe(viewer.user.passwordHash);
  expect(row.passwordHash).toStartWith('$argon2id$');
  expect(row.passwordVersion).toBe(1);
});

test('it keeps a password that was reset after the old one was checked', async () => {
  await using ctx = await setupTest();

  const viewer = await createViewer({ audience: 'service-accounts', db: ctx.db });

  await ctx.db
    .updateTable('users')
    .set({ passwordHash: 'the-hash-the-reset-wrote', passwordVersion: 1 })
    .where('id', '=', viewer.user.id)
    .execute();

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(
    client.changePassword({ password: 'newpassword123', passwordVersion: 0 }),
  ).rejects.toMatchObject({ code: 'PASSWORD_CHANGED' });

  const row = await ctx.db
    .selectFrom('users')
    .select('passwordHash')
    .where('id', '=', viewer.user.id)
    .executeTakeFirstOrThrow();

  expect(row.passwordHash).toBe('the-hash-the-reset-wrote');
});

test('it throws NOT_FOUND when the acting user no longer exists', async () => {
  await using ctx = await setupTest();

  const viewer = await createViewer({ audience: 'service-accounts', db: ctx.db });

  await ctx.db.deleteFrom('users').where('id', '=', viewer.user.id).execute();

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(
    client.changePassword({ password: 'newpassword123', passwordVersion: 0 }),
  ).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
});

test('it rejects an anonymous acting user with UNAUTHORIZED', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(
    client.changePassword({ password: 'newpassword123', passwordVersion: 0 }),
  ).rejects.toMatchObject({
    code: 'UNAUTHORIZED',
    data: { reason: 'missing-session' },
  });
});
