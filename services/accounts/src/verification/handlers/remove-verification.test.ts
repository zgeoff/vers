import { expect, test } from 'bun:test';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer, createTestDB } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { createAccountsService } from '../../create-accounts-service';
import { createIdleEmailQueue } from '../../test-utils/create-idle-email-queue';
import { seedVerification } from '../test-utils/seed-verification';

async function setupTest() {
  const db = await createTestDB();
  const service = await createAccountsService({ db: db.db, emailQueue: createIdleEmailQueue() });

  return { app: service.app, db: db.db, [Symbol.asyncDispose]: db[Symbol.asyncDispose] };
}

test('it deletes a verification record', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, {
    token: viewer.token,
  }).verification;

  const verification = await seedVerification(ctx);
  const result = await client.deleteVerification({ id: verification.id });

  expect(result).toStrictEqual({ deletedID: verification.id });

  const row = await ctx.db
    .selectFrom('verifications')
    .selectAll()
    .where('id', '=', verification.id)
    .executeTakeFirst();

  expect(row).toBeUndefined();
});

test('it throws NOT_FOUND when the verification does not exist', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, {
    token: viewer.token,
  }).verification;

  await expect(client.deleteVerification({ id: 'does-not-exist' })).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
});
