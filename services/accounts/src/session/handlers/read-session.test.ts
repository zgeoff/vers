import { expect, test } from 'bun:test';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer, createTestDB, createViewer } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { createAccountsService } from '../../create-accounts-service';
import { createIdleEmailQueue } from '../../test-utils/create-idle-email-queue';
import { seedSession } from '../test-utils/seed-session';

async function setupTest() {
  const db = await createTestDB();
  const service = await createAccountsService({ db: db.db, emailQueue: createIdleEmailQueue() });

  return { app: service.app, db: db.db, [Symbol.asyncDispose]: db[Symbol.asyncDispose] };
}

test('it returns an owned session by id', async () => {
  await using ctx = await setupTest();

  const viewer = await createViewer({ audience: 'service-accounts', db: ctx.db });
  const session = await seedSession(ctx, { userId: viewer.user.id });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const found = await client.getSession({ id: session.id });

  expect(found).toStrictEqual({
    createdAt: session.createdAt,
    expiresAt: session.expiresAt,
    id: session.id,
    ipAddress: session.ipAddress,
    updatedAt: session.updatedAt,
    userID: viewer.user.id,
    verified: session.verified,
  });
});

test('it returns null when the session belongs to a different user', async () => {
  await using ctx = await setupTest();

  const viewer = await createViewer({ audience: 'service-accounts', db: ctx.db });
  const other = await createViewer({ audience: 'service-accounts', db: ctx.db });
  const foreign = await seedSession(ctx, { userId: other.user.id });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const found = await client.getSession({ id: foreign.id });

  expect(found).toBeNull();
});

test('it returns null for an id that does not exist', async () => {
  await using ctx = await setupTest();

  const viewer = await createViewer({ audience: 'service-accounts', db: ctx.db });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const found = await client.getSession({ id: 'does-not-exist' });

  expect(found).toBeNull();
});

test('it rejects an anonymous acting user with UNAUTHORIZED', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  await expect(client.getSession({ id: 'x' })).rejects.toMatchObject({
    code: 'UNAUTHORIZED',
    data: { reason: 'missing-session' },
  });
});
