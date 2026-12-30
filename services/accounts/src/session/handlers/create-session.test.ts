import { expect, test } from 'bun:test';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer, createTestDB, createTestUser } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { createAccountsService } from '../../create-accounts-service';
import { createIdleEmailQueue } from '../../test-utils/create-idle-email-queue';

async function setupTest() {
  const db = await createTestDB();
  const service = await createAccountsService({ db: db.db, emailQueue: createIdleEmailQueue() });

  return { app: service.app, db: db.db, [Symbol.asyncDispose]: db[Symbol.asyncDispose] };
}

test('it creates an unverified session with the short duration by default', async () => {
  await using ctx = await setupTest();

  const created = await createTestUser(ctx.db);
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;
  const before = Date.now();

  const session = await client.createSession({
    ipAddress: '127.0.0.1',
    passwordVersion: 0,
    userID: created.user.id,
  });

  expect(session).toStrictEqual({
    createdAt: expect.toBeDate(),
    expiresAt: expect.toBeDate(),
    id: expect.toBeString(),
    ipAddress: '127.0.0.1',
    updatedAt: expect.toBeDate(),
    userID: created.user.id,
    verified: false,
  });

  expect(session.expiresAt.getTime() - before).toBeWithin(
    24 * 60 * 60 * 1000 - 5000,
    24 * 60 * 60 * 1000 + 5000,
  );
});

test('it creates a session with the long duration when rememberMe is set', async () => {
  await using ctx = await setupTest();

  const created = await createTestUser(ctx.db);
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;
  const before = Date.now();

  const session = await client.createSession({
    ipAddress: '127.0.0.1',
    passwordVersion: 0,
    rememberMe: true,
    userID: created.user.id,
  });

  expect(session.expiresAt.getTime() - before).toBeWithin(
    7 * 24 * 60 * 60 * 1000 - 5000,
    7 * 24 * 60 * 60 * 1000 + 5000,
  );
});

test('it honors an explicit expiresAt over the default duration', async () => {
  await using ctx = await setupTest();

  const created = await createTestUser(ctx.db);
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

  const session = await client.createSession({
    expiresAt,
    ipAddress: '127.0.0.1',
    passwordVersion: 0,
    userID: created.user.id,
  });

  expect(session.expiresAt).toStrictEqual(expiresAt);
});

test('it refuses a password version that is not the current one', async () => {
  await using ctx = await setupTest();

  const created = await createTestUser(ctx.db, { passwordVersion: 2 });
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  await expect(
    client.createSession({
      ipAddress: '127.0.0.1',
      passwordVersion: 1,
      userID: created.user.id,
    }),
  ).rejects.toMatchObject({ code: 'PASSWORD_CHANGED' });
});
