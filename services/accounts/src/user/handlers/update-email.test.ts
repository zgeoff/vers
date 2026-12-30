import { expect, test } from 'bun:test';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer, createTestDB, createViewer } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { createAccountsService } from '../../create-accounts-service';
import { createIdleEmailQueue } from '../../test-utils/create-idle-email-queue';
import { seedVerification } from '../test-utils/seed-verification';

async function setupTest() {
  const db = await createTestDB();
  const service = await createAccountsService({ db: db.db, emailQueue: createIdleEmailQueue() });

  return { app: service.app, db: db.db, [Symbol.asyncDispose]: db[Symbol.asyncDispose] };
}

test('it updates the acting user email', async () => {
  await using ctx = await setupTest();

  const viewer = await createViewer({ audience: 'service-accounts', db: ctx.db });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  const result = await client.updateEmail({ email: 'updated@test.com' });

  expect(result).toStrictEqual({ updatedID: viewer.user.id });

  const row = await ctx.db
    .selectFrom('users')
    .selectAll()
    .where('id', '=', viewer.user.id)
    .executeTakeFirstOrThrow();

  expect(row.email).toBe('updated@test.com');
});

test('it repoints an in-progress 2fa verification to the new email', async () => {
  await using ctx = await setupTest();

  const viewer = await createViewer({
    audience: 'service-accounts',
    db: ctx.db,
    user: { email: 'current@test.com' },
  });

  const verification = await seedVerification(ctx, {
    target: 'current@test.com',
    type: '2fa',
  });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await client.updateEmail({ email: 'updated@test.com' });

  const row = await ctx.db
    .selectFrom('verifications')
    .selectAll()
    .where('id', '=', verification.id)
    .executeTakeFirstOrThrow();

  expect(row.target).toBe('updated@test.com');
});

test('it repoints an in-progress 2fa-setup verification to the new email', async () => {
  await using ctx = await setupTest();

  const viewer = await createViewer({
    audience: 'service-accounts',
    db: ctx.db,
    user: { email: 'current@test.com' },
  });

  const verification = await seedVerification(ctx, {
    target: 'current@test.com',
    type: '2fa-setup',
  });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await client.updateEmail({ email: 'updated@test.com' });

  const row = await ctx.db
    .selectFrom('verifications')
    .selectAll()
    .where('id', '=', verification.id)
    .executeTakeFirstOrThrow();

  expect(row.target).toBe('updated@test.com');
});

test('it throws NOT_FOUND when the acting user no longer exists', async () => {
  await using ctx = await setupTest();

  const viewer = await createViewer({ audience: 'service-accounts', db: ctx.db });

  await ctx.db.deleteFrom('users').where('id', '=', viewer.user.id).execute();

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(client.updateEmail({ email: 'updated@test.com' })).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
});

test('it throws CONFLICT with field email when the email is taken', async () => {
  await using ctx = await setupTest();

  await createViewer({
    audience: 'service-accounts',
    db: ctx.db,
    user: { email: 'taken@test.com' },
  });

  const viewer = await createViewer({ audience: 'service-accounts', db: ctx.db });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(client.updateEmail({ email: 'taken@test.com' })).rejects.toMatchObject({
    code: 'CONFLICT',
    data: { field: 'email' },
  });
});

test('it rejects an anonymous acting user with UNAUTHORIZED', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, { token: viewer.token }).user;

  await expect(client.updateEmail({ email: 'anonymous@test.com' })).rejects.toMatchObject({
    code: 'UNAUTHORIZED',
    data: { reason: 'missing-session' },
  });
});
