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

test('it returns the acting user', async () => {
  await using ctx = await setupTest();

  const viewer = await createViewer({ audience: 'service-accounts', db: ctx.db });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  const result = await client.getCurrentUser({});

  expect(result).toStrictEqual({
    createdAt: viewer.user.createdAt,
    email: viewer.user.email,
    id: viewer.user.id,
    name: viewer.user.name,
    seed: viewer.user.seed,
    updatedAt: viewer.user.updatedAt,
    username: viewer.user.username,
  });
});

test('it throws UNAUTHORIZED when the acting user no longer exists', async () => {
  await using ctx = await setupTest();

  const viewer = await createViewer({ audience: 'service-accounts', db: ctx.db });

  await ctx.db.deleteFrom('users').where('id', '=', viewer.user.id).execute();

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(client.getCurrentUser({})).rejects.toMatchObject({
    code: 'UNAUTHORIZED',
    data: { reason: 'missing-session' },
  });
});

test('it rejects an anonymous acting user with UNAUTHORIZED', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(client.getCurrentUser({})).rejects.toMatchObject({
    code: 'UNAUTHORIZED',
    data: { reason: 'missing-session' },
  });
});
