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

test('it deletes an owned session', async () => {
  await using ctx = await setupTest();

  const viewer = await createViewer({ audience: 'service-accounts', db: ctx.db });
  const session = await seedSession(ctx, { userId: viewer.user.id });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const result = await client.deleteSession({ id: session.id });

  expect(result).toStrictEqual({});

  const row = await ctx.db
    .selectFrom('sessions')
    .selectAll()
    .where('id', '=', session.id)
    .executeTakeFirst();

  expect(row).toBeUndefined();
});

test('it does not delete a session owned by a different user', async () => {
  await using ctx = await setupTest();

  const viewer = await createViewer({ audience: 'service-accounts', db: ctx.db });
  const other = await createViewer({ audience: 'service-accounts', db: ctx.db });
  const foreign = await seedSession(ctx, { userId: other.user.id });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const result = await client.deleteSession({ id: foreign.id });

  expect(result).toStrictEqual({});

  const row = await ctx.db
    .selectFrom('sessions')
    .selectAll()
    .where('id', '=', foreign.id)
    .executeTakeFirst();

  expect(row).not.toBeUndefined();
});

test('it silently no-ops for a session that does not exist', async () => {
  await using ctx = await setupTest();

  const viewer = await createViewer({ audience: 'service-accounts', db: ctx.db });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  const result = await client.deleteSession({ id: 'does-not-exist' });

  expect(result).toStrictEqual({});
});

test('it rejects an anonymous acting user with UNAUTHORIZED', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).session;

  await expect(client.deleteSession({ id: 'x' })).rejects.toMatchObject({
    code: 'UNAUTHORIZED',
    data: { reason: 'missing-session' },
  });
});
