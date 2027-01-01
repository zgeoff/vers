import { expect, test } from 'bun:test';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { createFakeClock } from '@zgeoff/testing/clock';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { seedUser } from '../../test-utils/seed-user';

function setupTest() {
  return createTestAccounts();
}

test("it creates an unverified session that lasts a day by the service's clock", async () => {
  const startMs = Date.UTC(2026, 0, 1);

  await using ctx = await createTestAccounts({ clock: createFakeClock({ startMs }) });

  const created = await seedUser(ctx);
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const session = await client.createSession({
    ipAddress: '127.0.0.1',
    passwordVersion: 0,
    userID: created.user.id,
  });

  expect(session).toStrictEqual({
    createdAt: new Date(startMs),
    expiresAt: new Date(startMs + 24 * 60 * 60 * 1000),
    id: expect.toBeString(),
    ipAddress: '127.0.0.1',
    updatedAt: new Date(startMs),
    userID: created.user.id,
    verified: false,
  });
});

test('it creates a session with the long duration when rememberMe is set', async () => {
  await using ctx = await setupTest();

  const created = await seedUser(ctx);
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

  const created = await seedUser(ctx);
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

  const created = await seedUser(ctx, { passwordVersion: 2 });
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
